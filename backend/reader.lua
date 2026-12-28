-- Reads JSON that may be wrong or cut short: a web error page, or a file being written.
-- Millennium 3.10's json.decode ends the whole process with such a text, and pcall does not stop it.
local ESCAPES = { ['"'] = '"', ["\\"] = "\\", ["/"] = "/", b = "\b", f = "\f", n = "\n", r = "\r", t = "\t" }
local MAX_DEPTH = 100

local function utf8(code)
    if code < 0x80 then return string.char(code) end
    if code < 0x800 then return string.char(0xC0 + math.floor(code / 0x40), 0x80 + code % 0x40) end
    if code < 0x10000 then return string.char(0xE0 + math.floor(code / 0x1000), 0x80 + math.floor(code / 0x40) % 0x40, 0x80 + code % 0x40) end
    return string.char(0xF0 + math.floor(code / 0x40000), 0x80 + math.floor(code / 0x1000) % 0x40, 0x80 + math.floor(code / 0x40) % 0x40, 0x80 + code % 0x40)
end

local function skip(text, at) return text:find("[^ \t\r\n]", at) or #text + 1 end

local function read_string(text, at)
    local parts, from = {}, at + 1
    while true do
        local stop = text:find('["\\]', from) or error("cut")
        parts[#parts + 1] = text:sub(from, stop - 1)
        if text:byte(stop) == 34 then return table.concat(parts), stop + 1 end
        local kind = text:sub(stop + 1, stop + 1)
        from = stop + 2
        if kind == "u" then
            local code = tonumber(text:match("^%x%x%x%x", from) or error("escape"), 16)
            from = from + 4
            if code >= 0xD800 and code < 0xE000 then
                local low = tonumber(text:match("^\\u([dD][c-fC-F]%x%x)", from) or "", 16)
                if code < 0xDC00 and low then
                    code, from = 0x10000 + (code - 0xD800) * 0x400 + low - 0xDC00, from + 6
                else
                    code = 0xFFFD
                end
            end
            parts[#parts + 1] = utf8(code)
        else
            parts[#parts + 1] = ESCAPES[kind] or error("escape")
        end
    end
end

local LITERALS = { ["true"] = true, ["false"] = false }
local read

local function read_list(text, at, depth)
    local list, count = {}, 0
    at = skip(text, at + 1)
    if text:byte(at) == 93 then return list, at + 1 end
    while true do
        count = count + 1
        list[count], at = read(text, at, depth)
        at = skip(text, at)
        local mark = text:byte(at)
        if mark == 93 then return list, at + 1 end
        if mark ~= 44 then error("list") end
        at = at + 1
    end
end

local function read_object(text, at, depth)
    local object = {}
    at = skip(text, at + 1)
    if text:byte(at) == 125 then return object, at + 1 end
    while true do
        at = skip(text, at)
        if text:byte(at) ~= 34 then error("key") end
        local key
        key, at = read_string(text, at)
        at = skip(text, at)
        if text:byte(at) ~= 58 then error("colon") end
        object[key], at = read(text, at + 1, depth)
        at = skip(text, at)
        local mark = text:byte(at)
        if mark == 125 then return object, at + 1 end
        if mark ~= 44 then error("object") end
        at = at + 1
    end
end

function read(text, at, depth)
    if depth > MAX_DEPTH then error("depth") end
    at = skip(text, at)
    local mark = text:byte(at)
    if mark == 34 then return read_string(text, at) end
    if mark == 123 then return read_object(text, at, depth + 1) end
    if mark == 91 then return read_list(text, at, depth + 1) end
    local word = text:match("^%a+", at)
    if word == "null" then return nil, at + 4 end
    if word and LITERALS[word] ~= nil then return LITERALS[word], at + #word end
    local number = text:match("^-?%d[%d.eE+-]*", at) or error("value")
    return tonumber(number) or error("number"), at + #number
end

local M = {}

-- The table in that text, or nil. A null inside it is a missing value.
function M.table(text)
    if type(text) ~= "string" then return nil end
    local ok, value, stop = pcall(read, text, 1, 0)
    if ok and type(value) == "table" and skip(text, stop) > #text then return value end
end

return M
