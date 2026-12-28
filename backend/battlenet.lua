-- Battle.net: the account's own website says what games it has. The person signs in there, inside Steam's browser, and the session
-- never leaves it: only the names of the games arrive here. What is installed comes from the list of Blizzard's own updater.
local fs = require("fs")
local json = require("json")
local millennium = require("millennium")
local reader = require("reader")
local titles = require("titles")
local utils = require("utils")
local windows = require("windows")

local M = { id = "battlenet", name = "Battle.net", page_session = true, sign_in_url = "https://account.battle.net/" }

local LAUNCHER_PAGE = "https://www.blizzard.com/apps/battle.net/desktop"
local CLASSIC_PAGE = "https://www.blizzard.com/download/confirmation?platform=windows&locale=enUS&version=LIVE&id="
local UNINSTALL = "SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\"

-- By Blizzard's family code: the name, how Battle.net calls it, and its other name in the updater's list.
local GAMES = {
    S1 = { "StarCraft", "s1" },
    S2 = { "StarCraft II", "s2" },
    WoW = { "World of Warcraft", "wow" },
    WoWC = { "World of Warcraft Classic", "wow_classic" },
    Pro = { "Overwatch", "prometheus", "pro" },
    W1 = { "Warcraft: Orcs & Humans", "w1" },
    W1R = { "Warcraft I: Remastered", "w1r" },
    W2 = { "Warcraft II: Battle.net Edition", "w2be", "w2" },
    W2R = { "Warcraft II: Remastered", "w2r" },
    W3 = { "Warcraft III: Reforged", "w3" },
    WTCG = { "Hearthstone", "hs_beta", "hsb" },
    Hero = { "Heroes of the Storm", "heroes", "hero" },
    D3 = { "Diablo III", "diablo3", "d3" },
    OSI = { "Diablo II: Resurrected", "osi" },
    Fen = { "Diablo IV", "fenris" },
    ANBS = { "Diablo Immortal", "anbs" },
    GRY = { "Warcraft Rumble", "gryphon" },
    RTRO = { "Blizzard Arcade Collection", "rtro" },
    WLBY = { "Crash Bandicoot 4: It's About Time", "wlby" },
    VIPR = { "Call of Duty: Black Ops 4", "viper" },
    ODIN = { "Call of Duty: Modern Warfare", "odin" },
    LAZR = { "Call of Duty: Modern Warfare 2 Campaign Remastered", "lazarus", "lazr" },
    ZEUS = { "Call of Duty: Black Ops Cold War", "zeus" },
    FORE = { "Call of Duty: Vanguard", "fore" },
    AUKS = { "Call of Duty: Modern Warfare II", "auks" },
    COOP = { "Call of Duty: Modern Warfare III", "coop" },
    SPOT = { "Call of Duty: Black Ops 6", "spot" },
}
-- It left Battle.net for Steam in 2019, and the account still names it.
local GONE = { DST2 = true }

-- The old games, which Battle.net does not install. "game" is the one that has them inside.
local CLASSICS = {
    { "d1", "Diablo", folder = "Diablo", value = "InstallLocation", program = "Diablo.exe" },
    { "d2", "Diablo II", folder = "Diablo II", value = "DisplayIcon", program = "Game.exe" },
    { "d2LOD", "Diablo II: Lord of Destruction", folder = "Diablo II", value = "DisplayIcon", program = "Game.exe" },
    { "w3ROC", "Warcraft III: Reign of Chaos", game = "w3" },
    { "w3tft", "Warcraft III: The Frozen Throne", game = "w3" },
    { "sca", "StarCraft Anthology", game = "s1" },
}

local saved

local function path()
    return millennium.get_install_path() .. "\\config\\bibliotecas-battlenet.json"
end

local function load()
    if not saved then saved = reader.table(fs.exists(path()) and utils.read_file(path()) or nil) or {} end
    return saved
end

local function save()
    local text = json.encode(saved)
    local new = path() .. ".new"
    if not utils.write_file(new, text) then return false end
    fs.rename(new, path())
    return utils.read_file(path()) == text
end

-- Blizzard's title numbers are the family code: 5730135 is "WoW".
local function family_of(number)
    if type(number) ~= "number" or number < 1 or number >= 2 ^ 32 or number % 1 ~= 0 then return nil end
    local code = ""
    while number > 0 do
        code = string.char(number % 256) .. code
        number = math.floor(number / 256)
    end
    return code:find("^%w+$") and code or nil
end

local function clean(name)
    if type(name) ~= "string" then return nil end
    name = name:gsub("\194\160", " "):gsub("\194\174", ""):gsub("\226\132\162", ""):match("^%s*(.-)%s*$")
    return name ~= "" and name or nil
end

-- Takes what the page of the account says: { games = { { id, name } }, classics = { { name } } }.
function M.sign_in(text)
    local data = reader.table(text)
    if not data or type(data.games) ~= "table" or type(data.classics) ~= "table" then return "Battle.net entregó una lista que no se entiende." end
    local games, seen = {}, {}
    local function add(id, title, classic)
        if seen[id] then return end
        seen[id] = true
        games[#games + 1] = { id = id, title = title, classic = classic }
    end
    for _, entry in ipairs(data.games) do
        local family = type(entry) == "table" and family_of(entry.id)
        local title = family and not GONE[family] and (GAMES[family] and GAMES[family][1] or clean(entry.name))
        if title then add(family, title) end
        if family == "WoW" then add("WoWC", GAMES.WoWC[1]) end
    end
    for _, entry in ipairs(data.classics) do
        local title = type(entry) == "table" and clean(entry.name)
        if title then
            local id = title
            for _, classic in ipairs(CLASSICS) do
                if titles.key(classic[2]) == titles.key(title) then id, title = classic[1], classic[2] end
            end
            add(id, title, true)
        end
    end
    table.sort(games, function(a, b) return a.title:lower() < b.title:lower() end)
    saved = { signed_in = true, games = games }
    if not save() then return "No se pudo guardar la lista de Battle.net." end
end

-- The website asked for the password again. The games stay.
function M.expire()
    load().signed_in = false
    save()
end

function M.sign_out()
    saved = {}
    if fs.exists(path()) then fs.remove(path()) end
    if fs.exists(path()) then return "No se pudo borrar la lista de Battle.net." end
end

-- The fields of a protobuf message, or nil if it is damaged. Of a repeated one, all of them in "each".
local function fields(data, each)
    local at, found = 1, {}
    local function number()
        local value, scale = 0, 1
        for _ = 1, 10 do
            local byte = data:byte(at)
            if not byte then return nil end
            at = at + 1
            value = value + byte % 128 * scale
            if byte < 128 then return value end
            scale = scale * 128
        end
    end
    while at <= #data do
        local tag = number()
        local kind, value = tag and tag % 8, nil
        if kind == 0 then
            value = number()
        elseif kind == 1 or kind == 2 or kind == 5 then
            local size = kind == 1 and 8 or kind == 5 and 4 or number()
            if not size or at + size - 1 > #data then return nil end
            value = data:sub(at, at + size - 1)
            at = at + size
        end
        if value == nil then return nil end
        local field = math.floor(tag / 8)
        if each and field == each.field then each[#each + 1] = value else found[field] = value end
    end
    return found
end

local function inside(message, field)
    local value = message and message[field]
    return type(value) == "string" and fields(value) or nil
end

-- For each product of the updater, its folder and whether it can be played.
local function products()
    local found = {}
    local file = os.getenv("ProgramData") .. "\\Battle.net\\Agent\\product.db"
    local data = fs.exists(file) and utils.read_file(file)
    local installs = { field = 1 }
    if not data or not fields(data, installs) then return found end
    for _, install in ipairs(installs) do
        local product = type(install) == "string" and fields(install)
        local settings, state = inside(product, 3), inside(inside(product, 4), 1)
        local folder = settings and settings[1]
        if type(folder) == "string" and folder ~= "" then
            local entry = { folder = folder:gsub("/", "\\"):gsub("\\+$", ""), ready = state ~= nil and (state[1] == 1 or state[2] == 1) }
            for _, field in ipairs({ 1, 2 }) do
                -- "diablo3_enus" is diablo3.
                local name = product[field]
                if type(name) == "string" then found[name:lower():gsub("_%l%l%l%l$", "")] = entry end
            end
        end
    end
    return found
end

local function launcher(list)
    local folder = list.bna and list.bna.folder
    if folder and fs.exists(folder .. "\\Battle.net.exe") then return folder .. "\\Battle.net.exe" end
    local command = windows.registry_string("battlenet\\shell\\open\\command", nil, true)
    local exe = command and command:match('^"([^"]+)"')
    return exe and fs.exists(exe) and exe or nil
end

local function classic(id)
    for _, entry in ipairs(CLASSICS) do
        if entry[1] == id then return entry end
    end
end

local function classic_program(entry)
    local place = entry and entry.folder and windows.registry_string(UNINSTALL .. entry.folder, entry.value)
    if not place then return nil end
    local program = (place:lower():find("%.exe") and place:match("^(.*)\\") or place:gsub("\\+$", "")) .. "\\" .. entry.program
    return fs.exists(program) and program or nil
end

-- The program and its options, and whether that plays the game.
local function how_to_open(game, list, exe)
    -- A web page, in the person's own browser.
    local function page(url) return os.getenv("SystemRoot") .. "\\explorer.exe", '"' .. url .. '"', false end

    local old = game.classic and classic(game.id)
    local program = old and classic_program(old)
    if program then return program, "", true end
    if game.classic and not (old and old.game) then return page(old and CLASSIC_PAGE .. old[1] or LAUNCHER_PAGE) end
    if not exe then return page(LAUNCHER_PAGE) end
    if old then return exe, "--game=" .. old.game, false end

    local known = GAMES[game.id]
    local code = known and known[2] or game.id:lower()
    local product = list[code] or known and list[known[3] or ""]
    if not (product and product.ready and fs.exists(product.folder)) then return exe, "--install --game=" .. code, false end
    if game.id == "WoWC" then
        local wow = product.folder .. "\\World of Warcraft Launcher.exe"
        if fs.exists(wow) then return wow, "--productcode=wow_classic", true end
        return exe, "--game=wow_classic", true
    end
    return exe, '--exec="launch ' .. game.id .. '"', true
end

function M.library()
    local data = load()
    local list = products()
    local exe, games = launcher(list), {}
    for _, game in ipairs(type(data.games) == "table" and data.games or {}) do
        local program, options, installed = how_to_open(game, list, exe)
        games[#games + 1] = {
            key = M.id .. ":" .. game.id,
            title = game.title,
            images = {},
            installed = installed,
            exe = '"' .. program .. '"',
            folder = '"' .. program:match("^(.*)\\") .. '"',
            options = options,
        }
    end
    -- Without the launcher the games are listed all the same, and Install leads to it.
    return { available = true, signed_in = data.signed_in == true, games = games, note = not exe and "Falta instalar Battle.net" or nil }
end

return M
