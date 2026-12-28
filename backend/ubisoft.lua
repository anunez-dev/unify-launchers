-- Library of Ubisoft Connect, from two files of its local cache: configurations (titles) and ownership.
-- Nothing else in that folder is opened, and nothing leaves the computer.
local fs = require("fs")
local windows = require("windows")

local M = { id = "ubisoft", name = "Ubisoft" }

local ASSETS = "https://ubistatic3-a.akamaihd.net/orbit/uplay_launcher_3_0/assets/"
local REGISTRY = "SOFTWARE\\WOW6432Node\\Ubisoft\\Launcher"
local PLACEHOLDERS = { [""] = true, gamename = true, l1 = true, name = true, ["ubisoft game"] = true }
local LEGACY_OWNERSHIP_OFFSET = 0x108

local function read_file(path)
    local file = io.open(path, "rb")
    if not file then return nil end
    local data = file:read("*a")
    file:close()
    return data
end

---------------------------------------------------------------- protobuf

local function varint(data, pos)
    local value, factor = 0, 1
    for _ = 1, 10 do
        local byte = data:byte(pos)
        if not byte then return nil end
        pos = pos + 1
        value = value + (byte % 128) * factor
        if byte < 128 then return value, pos end
        factor = factor * 128
    end
    return nil
end

-- List of {number, value}. Damaged data ends the list and keeps what was read before it.
local function fields(data)
    local list, pos = {}, 1
    while pos <= #data do
        local tag, size, value
        tag, pos = varint(data, pos)
        if not tag or tag < 8 then return list, false end
        local wire = tag % 8
        if wire == 0 then
            value, pos = varint(data, pos)
            if not value then return list, false end
        else
            if wire == 2 then size, pos = varint(data, pos) else size = (wire == 1 and 8) or (wire == 5 and 4) or nil end
            if not size or pos + size - 1 > #data then return list, false end
            value, pos = data:sub(pos, pos + size - 1), pos + size
        end
        list[#list + 1] = { math.floor(tag / 8), value }
    end
    return list, true
end

local function message(data)
    if type(data) ~= "string" then return {} end
    local list, complete = fields(data)
    local record = {}
    if complete then for _, field in ipairs(list) do record[field[1]] = field[2] end end
    return record
end

---------------------------------------------------------------- cache files

-- Since version 175 the files are encrypted (.vdat) with a key that Windows protects for the current user.
local function decrypt(data, store)
    local envelope = message(message(data)[1])
    local header = message(envelope[1])
    local crypto = message(header[2])
    local key_id, nonce, tag = crypto[2], crypto[3], crypto[4]
    if header[1] ~= 1 or crypto[1] ~= 1 or type(envelope[2]) ~= "string" then return nil, "formato desconocido" end
    -- The key id becomes a file name.
    if type(key_id) ~= "string" or #key_id ~= 32 or not key_id:match("^%w+$")
        or type(nonce) ~= "string" or #nonce ~= 12 or type(tag) ~= "string" or #tag ~= 16 then
        return nil, "formato desconocido"
    end
    local protected = read_file(store .. "\\" .. key_id .. ".bin")
    local key = protected and windows.unprotect(protected)
    if not key or #key ~= 32 then return nil, "clave no disponible" end
    local plain = windows.aes_gcm_decrypt(key, nonce, tag, envelope[2])
    if not plain then return nil, "no se pudo descifrar" end
    return plain
end

local function stamp(path)
    return path .. "|" .. tostring(fs.file_size(path)) .. "|" .. tostring(fs.last_write_time(path))
end

-- Newest file of a cache folder. The name of the ownership file is the user id, so it is never logged.
local function newest(folder)
    local best, best_time
    for _, entry in ipairs(fs.is_directory(folder) and fs.list(folder) or {}) do
        if not entry.is_directory then
            local time = fs.last_write_time(entry.path) or 0
            -- An outdated plain file can stay next to the encrypted one.
            if entry.path:lower():match("%.vdat$") then time = time + 1e12 end
            if not best or time > best_time then best, best_time = entry.path, time end
        end
    end
    return best
end

local function load_cache(path, data_folder)
    local data = read_file(path)
    if not data then return nil, false, "no se puede leer" end
    if not path:lower():match("%.vdat$") then return data, false end
    local plain, problem = decrypt(data, data_folder .. "\\store")
    return plain, true, problem
end

---------------------------------------------------------------- titles

local ESCAPES = { n = "\n", t = "\t", ['"'] = '"', ["\\"] = "\\", ["/"] = "/", ["0"] = "\0" }

local function utf8_char(code)
    if code < 0x80 then return string.char(code) end
    if code < 0x800 then return string.char(0xC0 + math.floor(code / 64), 0x80 + code % 64) end
    return string.char(0xE0 + math.floor(code / 4096), 0x80 + math.floor(code / 64) % 64, 0x80 + code % 64)
end

local function scalar(text)
    text = text:gsub("%s+$", "")
    local quote = text:sub(1, 1)
    if quote == "'" then return (text:match("^'(.*)'") or text:sub(2)):gsub("''", "'") .. "" end
    if quote == '"' then
        text = text:match('^"(.*)"') or text:sub(2)
        text = text:gsub("\\x(%x%x)", function(hex) return utf8_char(tonumber(hex, 16)) end)
        text = text:gsub("\\u(%x%x%x%x)", function(hex) return utf8_char(tonumber(hex, 16)) end)
        return (text:gsub("\\(.)", ESCAPES))
    end
    return (text:gsub("%s+#.*$", ""))
end

-- The few values needed of the YAML description, by path ("root.name"). Only plain keys, no lists.
local function outline(yaml)
    local values, stack = {}, {}
    for line in yaml:gsub("\t", " "):gmatch("[^\r\n]+") do
        local indent, key, rest = line:match("^( *)([%w_%-]+):%s*(.*)$")
        if key then
            while #stack > 0 and stack[#stack].indent >= #indent do stack[#stack] = nil end
            local path = (#stack > 0 and stack[#stack].path .. "." or "") .. key
            if rest == "" then values[path] = values[path] or true else values[path] = scalar(rest) end
            stack[#stack + 1] = { indent = #indent, path = path }
        end
    end
    return values
end

local function describe(yaml)
    local values = outline(yaml)
    local function text(path)
        local value = values[path]
        return type(value) == "string" and value or ""
    end
    -- Some values are only the name of a text in the localizations.
    local function resolved(path)
        local value = text(path)
        local translated = value ~= "" and text("localizations.default." .. value) or ""
        return translated ~= "" and translated or value
    end
    local title = resolved("root.name")
    for _, path in ipairs({ "root.installer.game_identifier", "localizations.default.GAMENAME" }) do
        if PLACEHOLDERS[title:lower()] then title = text(path) end
    end
    if PLACEHOLDERS[title:lower()] or not values["root.start_game"] then return nil end
    local function image(key)
        local file = resolved("root." .. key)
        return file:match("^[%w_%-]+%.%a+$") and ASSETS .. file or nil
    end
    return {
        title = title,
        images = { capsule = image("thumb_image"), hero = image("background_image"), logo = image("logo_image") },
        platform = text("root.third_party_platform.name"):lower(),
    }
end

---------------------------------------------------------------- library

local cached = { key = nil, products = nil }

local function products(data_folder)
    local configuration = newest(data_folder .. "\\cache\\configuration")
    local ownership = newest(data_folder .. "\\cache\\ownership")
    if not configuration or not ownership then
        return nil, "Abre Ubisoft Connect e inicia sesión una vez."
    end
    local key = stamp(configuration) .. stamp(ownership)
    if cached.key == key then return cached.products end

    local titles, _, problem = load_cache(configuration, data_folder)
    if not titles then return nil, "Ubisoft, configuración: " .. problem end
    local owned_data, encrypted, owned_problem = load_cache(ownership, data_folder)
    if not owned_data then return nil, "Ubisoft, propiedad: " .. owned_problem end

    local owned = {}
    for _, field in ipairs((fields(encrypted and owned_data or owned_data:sub(LEGACY_OWNERSHIP_OFFSET + 1)))) do
        if field[1] == 1 then
            local record = message(field[2])
            for number = 1, 2 do if type(record[number]) == "number" then owned[record[number]] = true end end
        end
    end

    local list = {}
    for _, field in ipairs((fields(titles))) do
        local record = message(field[2])
        local id, launch_id = record[1], record[2]
        if type(launch_id) ~= "number" or launch_id == 0 then launch_id = id end
        if type(id) == "number" and id ~= 0 and type(record[3]) == "string" and (owned[id] or owned[launch_id]) then
            local game = describe(record[3])
            -- Copies that Steam itself sells are already in the library.
            if game and game.platform ~= "steam" then
                game.id, game.launch_id = string.format("%.0f", id), string.format("%.0f", launch_id)
                list[#list + 1] = game
            end
        end
    end
    cached = { key = key, products = list }
    return list
end

local function is_installed(launch_id)
    local folder = windows.registry_string(REGISTRY .. "\\Installs\\" .. launch_id, "InstallDir")
    if not folder then return false end
    local file = io.open((folder:gsub("[/\\]+$", "")) .. "\\uplay_install.state", "rb")
    if not file then return false end
    local first = file:read(1)
    file:close()
    return first == "\10"
end

-- Returns {available, games} or nil and the reason.
function M.library()
    local folder = windows.registry_string(REGISTRY, "InstallDir")
    if not folder then return { available = false, games = {} } end
    folder = folder:gsub("/", "\\"):gsub("\\+$", "")
    local list, problem = products(os.getenv("LOCALAPPDATA") .. "\\Ubisoft Game Launcher")
    if not list then return nil, problem end

    local games = {}
    for _, product in ipairs(list) do
        local installed = is_installed(product.launch_id)
        games[#games + 1] = {
            key = M.id .. ":" .. product.id,
            title = product.title,
            images = product.images,
            installed = installed,
            exe = '"' .. folder .. '\\UbisoftConnect.exe"',
            folder = '"' .. folder .. '"',
            options = installed and "uplay://launch/" .. product.launch_id or "uplay://install/" .. product.id,
        }
    end
    return { available = true, games = games }
end

return M
