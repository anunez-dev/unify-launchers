-- Selects a game in the window of a launcher that has no order for it, the way a screen reader would: through Windows' UI Automation.
-- It only reads names in that window and presses the game in the list. It never presses Install.
local ffi = require("ffi")
local titles = require("titles")

ffi.cdef [[
typedef struct { uint32_t a; uint16_t b, c; uint8_t d[8]; } BIB_GUID;
void *FindWindowA(const char *class, const char *title);
int IsWindowVisible(void *window);
int32_t CoInitializeEx(void *reserved, uint32_t mode);
void CoUninitialize(void);
int32_t CoCreateInstance(const BIB_GUID *class, void *outer, uint32_t context, const BIB_GUID *interface, void **out);
void SysFreeString(uint16_t *text);
uint32_t SysStringLen(const uint16_t *text);
int WideCharToMultiByte(uint32_t page, uint32_t flags, const uint16_t *text, int length, char *out, int size, void *default_char, void *used);
typedef uint32_t (*BIB_RELEASE)(void *self);
typedef int32_t (*BIB_ACT)(void *self);
typedef int32_t (*BIB_GET)(void *self, void **out);
typedef int32_t (*BIB_GET_TEXT)(void *self, uint16_t **out);
typedef int32_t (*BIB_GET_INT)(void *self, int *out);
typedef int32_t (*BIB_GET_AT)(void *self, int which, void **out);
typedef int32_t (*BIB_FROM)(void *self, void *from, void **out);
typedef int32_t (*BIB_ADD)(void *self, int what);
typedef int32_t (*BIB_FIND)(void *self, int scope, void *condition, void *cache, void **out);
]]

local user32, ole32, oleaut32 = ffi.load("user32"), ffi.load("ole32"), ffi.load("oleaut32")
local CLASS = ffi.new("BIB_GUID", { 0xff48dba4, 0x60ef, 0x4201, { 0xaa, 0x87, 0x54, 0x10, 0x3e, 0xef, 0x59, 0x4e } })
local INTERFACE = ffi.new("BIB_GUID", { 0x30cbe57d, 0xd9d0, 0x452a, { 0xab, 0x13, 0x7a, 0xc5, 0xac, 0x48, 0x25, 0xee } })
local IN_PROCESS, DESCENDANTS, INVOKE_PATTERN, UTF8 = 1, 4, 10000, 65001
local NAME_PROPERTY, CLASS_PROPERTY = 30005, 30012
-- Places of the functions in each interface of UIAutomationClient.h.
local RELEASE = 2
local ELEMENT_FROM_HANDLE, CREATE_CACHE, CREATE_TRUE_CONDITION, ADD_PROPERTY = 6, 20, 21, 3
local FIND_ALL_CACHED, GET_PATTERN, CACHED_NAME, CACHED_CLASS = 8, 16, 55, 62
local LENGTH, GET_ELEMENT = 3, 4
local INVOKE = 3

local M = {}

local function method(object, index, kind) return ffi.cast(kind, ffi.cast("void ***", object)[0][index]) end

local function text(element, property)
    local out = ffi.new("uint16_t *[1]")
    if method(element, property, "BIB_GET_TEXT")(element, out) ~= 0 or out[0] == nil then return "" end
    local length = oleaut32.SysStringLen(out[0])
    local buffer = ffi.new("char[?]", length * 3 + 1)
    local size = length > 0 and ffi.C.WideCharToMultiByte(UTF8, 0, out[0], length, buffer, length * 3, nil, nil) or 0
    oleaut32.SysFreeString(out[0])
    return ffi.string(buffer, size)
end

-- "keep" remembers what has to be released at the end, whatever happens.
local function get(keep, object, index, kind, ...)
    local out = ffi.new("void *[1]")
    local arguments = { ... }
    arguments[#arguments + 1] = out
    if method(object, index, kind)(object, unpack(arguments)) ~= 0 or out[0] == nil then return nil end
    keep[#keep + 1] = out[0]
    return out[0]
end

local function press(keep, element)
    local pattern = get(keep, element, GET_PATTERN, "BIB_GET_AT", INVOKE_PATTERN)
    return pattern ~= nil and method(pattern, INVOKE, "BIB_ACT")(pattern) == 0
end

local function look(keep, window, title)
    local out = ffi.new("void *[1]")
    if ole32.CoCreateInstance(CLASS, nil, IN_PROCESS, INTERFACE, out) ~= 0 then return "failed" end
    local automation = out[0]
    keep[#keep + 1] = automation
    local root = get(keep, automation, ELEMENT_FROM_HANDLE, "BIB_FROM", window)
    local all = get(keep, automation, CREATE_TRUE_CONDITION, "BIB_GET")
    -- The names come with the list: asking for them one by one would take longer. Going through the window takes about three seconds.
    local cache = get(keep, automation, CREATE_CACHE, "BIB_GET")
    if not root or not all or not cache then return "waiting" end
    for _, property in ipairs({ NAME_PROPERTY, CLASS_PROPERTY }) do method(cache, ADD_PROPERTY, "BIB_ADD")(cache, property) end
    local list = get(keep, root, FIND_ALL_CACHED, "BIB_FIND", DESCENDANTS, all, cache)
    local count = ffi.new("int[1]")
    if not list or method(list, LENGTH, "BIB_GET_INT")(list, count) ~= 0 then return "waiting" end
    local wanted, item, games, current, home = titles.key(title), nil, false, false, nil
    for i = 0, count[0] - 1 do
        local element = get(keep, list, GET_ELEMENT, "BIB_GET_AT", i)
        if element then
            local class = text(element, CACHED_CLASS)
            if class:find("gameItem", 1, true) then
                item, games, current = element, true, class:find("__current", 1, true) ~= nil
            elseif class:find("navItem", 1, true) then
                -- The first link of the header is the one of the games.
                home = home or { element, class:find("__active", 1, true) ~= nil }
            elseif item and titles.key(text(element, CACHED_NAME)) == wanted then
                if current then return "done" end
                return press(keep, item) and "pressed" or "waiting"
            end
        end
    end
    -- Another page of the launcher: its games are not there.
    if not games and home and not home[2] then press(keep, home[1]) end
    return "waiting"
end

-- One attempt. "waiting" while the window or the game are not there, "pressed", or "done" when the game is the selected one.
function M.select(class, name, title)
    local window = user32.FindWindowA(class, name)
    if window == nil or user32.IsWindowVisible(window) == 0 then return "waiting" end
    local started = ole32.CoInitializeEx(nil, 0) >= 0
    local keep = {}
    local ok, result = pcall(look, keep, window, title)
    for i = #keep, 1, -1 do method(keep[i], RELEASE, "BIB_RELEASE")(keep[i]) end
    if started then ole32.CoUninitialize() end
    if not ok then error(result, 0) end
    return result
end

return M
