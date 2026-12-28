-- Pictures for the games: first Steam's own, which are public, and then SteamGridDB, with the person's key.
local fs = require("fs")
local http = require("http")
local json = require("json")
local millennium = require("millennium")
local reader = require("reader")
local titles = require("titles")
local utils = require("utils")
local windows = require("windows")

local M = {}

local SEARCH = "https://store.steampowered.com/api/storesearch/?l=english&cc=US&term="
local ITEMS = "https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json="
local ASSETS = "https://shared.steamstatic.com/store_item_assets/"
local ICONS = "https://shared.steamstatic.com/community_assets/images/apps/"
local GRID = "https://www.steamgriddb.com/api/v2/"
-- What each picture of Steam is called there. Only still ones, and the site already leaves out adult and joke ones.
local GRID_SLOTS = {
    capsule = "grids/%s?dimensions=600x900&types=static&mimes=image/png,image/jpeg",
    header = "grids/%s?dimensions=920x430,460x215&types=static&mimes=image/png,image/jpeg",
    hero = "heroes/%s?dimensions=1920x620,3840x1240&types=static&mimes=image/png,image/jpeg",
    logo = "logos/%s?types=static&mimes=image/png",
    icon = "icons/%s?types=static&mimes=image/png",
}

local function folder() return millennium.get_install_path() .. "\\config\\" end
local function key_path() return folder() .. "bibliotecas-steamgriddb.dat" end

local key
local function load_key()
    if key == nil then
        local secret = fs.exists(key_path()) and utils.read_file(key_path())
        key = secret and windows.unprotect(secret) or false
    end
    return key
end

-- Returns the answer, or nil and the status.
local function get(url, headers)
    local response = http.get(url, { user_agent = "Unify Launchers", headers = headers, timeout = 15 })
    if not response then return nil, 0 end
    local data = response.status == 200 and reader.table(response.body)
    return data or nil, response.status
end

local function grid(path) return get(GRID .. path, { Authorization = "Bearer " .. load_key() }) end

function M.has_key() return load_key() ~= false end

function M.save_key(text)
    if text == "" then
        key = false
        if fs.exists(key_path()) then fs.remove(key_path()) end
        return nil
    end
    if not text:find("^%w+$") then return "Esa clave no parece de SteamGridDB." end
    local before = load_key()
    key = text
    local data, status = grid("search/autocomplete/portal")
    local secret = data and windows.protect(text)
    if secret and utils.write_file(key_path(), secret) then return nil end
    key = before
    if status == 401 or status == 403 then return "SteamGridDB no acepta esa clave." end
    return data and "No se pudo guardar la clave." or "SteamGridDB no responde (" .. status .. ")."
end

-- The first result with that name.
local function pick(results, wanted, make_key)
    for _, result in ipairs(type(results) == "table" and results or {}) do
        if type(result.name) == "string" and (result.type == "app" or result.types) and make_key(result.name) == wanted then return result.id end
    end
end

local function add(images, slot, url)
    images[slot] = images[slot] or {}
    table.insert(images[slot], url)
end

local function steam_pictures(apps)
    local ids, found = {}, {}
    for app in pairs(apps) do ids[#ids + 1] = { appid = app } end
    if #ids == 0 then return found end
    local data = get(ITEMS .. utils.url_encode(json.encode({
        ids = ids, context = { language = "english", country_code = "US" }, data_request = { include_assets = true },
    })))
    local items = data and type(data.response) == "table" and data.response.store_items
    if type(items) ~= "table" then return nil end
    for _, item in ipairs(items) do
        local assets = item.assets
        if type(assets) == "table" and type(assets.asset_url_format) == "string" then
            local images = {}
            for slot, names in pairs({ capsule = { "library_capsule_2x", "library_capsule" }, header = { "header_2x", "header" }, hero = { "library_hero" } }) do
                for _, name in ipairs(names) do
                    -- "portrait" is what Steam makes when there is no cover: the header over a blur. The launcher's is better.
                    if type(assets[name]) == "string" and not assets[name]:find("portrait.png", 1, true) then
                        local file = assets[name]
                        add(images, slot, ASSETS .. assets.asset_url_format:gsub("%${FILENAME}", function() return file end))
                    end
                end
            end
            if images.hero then add(images, "logo", ASSETS .. "steam/apps/" .. item.appid .. "/logo.png") end
            if type(assets.community_icon) == "string" then add(images, "icon", ICONS .. item.appid .. "/" .. assets.community_icon .. ".jpg") end
            found[item.appid] = images
        end
    end
    return found
end

-- Fills what is missing. Returns false if the site failed, so that it is tried again another day.
local function grid_pictures(title, app, images)
    local place = app and "steam/" .. app
    if not place then
        local data, status = grid("search/autocomplete/" .. utils.url_encode(titles.words(title)))
        if not data then return status == 404 end
        local id = pick(data.data, titles.key(title), titles.key) or pick(data.data, titles.loose_key(title), titles.loose_key)
        if not id then return true end
        place = "game/" .. id
    end
    local good = true
    for slot, path in pairs(GRID_SLOTS) do
        -- The logo of Steam is a guess that may not exist, and its icon is tiny.
        if not images[slot] or slot == "logo" or slot == "icon" then
            local data, status = grid(path:format(place))
            local first = data and type(data.data) == "table" and data.data[1]
            if type(first) == "table" and type(first.url) == "string" then
                if slot == "icon" then images.icon = { first.url, images.icon and images.icon[1] } else add(images, slot, first.url) end
            elseif not data and status ~= 404 then
                good = false
            end
        end
    end
    return good
end

-- games: { { key, title } }. For each key, its pictures and how good they are:
-- 2 there is nothing better to look for, 1 SteamGridDB might have more, 0 something failed.
function M.find(games)
    local chosen, apps, loose, result = {}, {}, {}, {}
    for _, game in ipairs(games) do
        local data = get(SEARCH .. utils.url_encode(titles.words(game.title)))
        result[game.key] = { level = data and 2 or 0, images = {} }
        if data then
            chosen[game.key] = pick(data.items, titles.key(game.title), titles.key)
            loose[game.key] = pick(data.items, titles.loose_key(game.title), titles.loose_key)
        end
        for _, app in pairs({ chosen[game.key], loose[game.key] }) do apps[app] = true end
    end

    local pictures = steam_pictures(apps)
    for _, game in ipairs(games) do
        local entry, app = result[game.key], chosen[game.key]
        if not pictures then entry.level = 0 end
        -- A copy: two launchers may sell the same game.
        for slot, urls in pairs(pictures and pictures[app] or {}) do entry.images[slot] = { unpack(urls) } end
        if M.has_key() and entry.level > 0 and not grid_pictures(game.title, app, entry.images) then entry.level = 0 end
        if not app and loose[game.key] and pictures then
            for slot, urls in pairs(pictures[loose[game.key]] or {}) do
                if not entry.images[slot] then entry.images[slot] = { unpack(urls) } end
            end
        end
        if entry.level > 0 and not M.has_key() and not (app and entry.images.capsule and entry.images.hero) then entry.level = 1 end
        if not next(entry.images) then entry.images = nil end
    end
    return result
end

-- For the pictures that a web page may not read by itself.
function M.download(url)
    if not url:find("^https://[%w-]+%.steamgriddb%.com/") then return nil end
    local file = folder() .. "bibliotecas-imagen.tmp"
    local done = http.download(url, file, { user_agent = "Unify Launchers", timeout = 30 })
    local data = done and done.status == 200 and utils.read_file(file)
    if fs.exists(file) then fs.remove(file) end
    return data and utils.base64_encode(data)
end

-- Steam only takes an icon from a file. Returns where it is.
function M.save_icon(name, data)
    if not name:find("^%d+$") then return nil end
    local place = folder() .. "bibliotecas-iconos"
    if not fs.exists(place) then fs.create_directories(place) end
    local file = place .. "\\" .. name .. ".png"
    local png = utils.base64_decode(data)
    if type(png) ~= "string" or png:sub(2, 4) ~= "PNG" or not utils.write_file(file, png) then return nil end
    return file
end

function M.remove_icon(name)
    local file = folder() .. "bibliotecas-iconos\\" .. tostring(name) .. ".png"
    if tostring(name):find("^%d+$") and fs.exists(file) then fs.remove(file) end
end

return M
