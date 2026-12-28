-- Rockstar Games: its launcher downloads one file for each game of the account, and the names of those files tell which ones they are.
-- The files are encrypted and nobody opens them here. There is no sign-in, and nothing leaves this computer.
local fs = require("fs")
local picker = require("picker")
local windows = require("windows")

local M = { id = "rockstar", name = "Rockstar Games" }

local UNINSTALL = "SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\"
local FOLDERS = "SOFTWARE\\WOW6432Node\\Rockstar Games\\"

-- In the launcher, the three are one.
local TRILOGY = "Grand Theft Auto: The Trilogy - The Definitive Edition"

-- By Rockstar's code: the name, its keys in the list of installed programs, its key in Rockstar's own list, and its programs.
-- "wrapper" programs call the launcher and need to be told the folder.
local GAMES = {
    gta3 = { "Grand Theft Auto III", { "{92B94569-6683-4617-8C54-EB27A1B51B30}" }, "Grand Theft Auto III", { "gta3.exe" } },
    gtavc = { "Grand Theft Auto: Vice City", { "{4B35F00C-E63D-40DC-9839-DF15A33EAC46}" }, "Grand Theft Auto: Vice City", { "gta-vc.exe" } },
    gtasa = { "Grand Theft Auto: San Andreas", { "{D417C96A-FCC7-4590-A1BB-FAF73F5BC98E}" }, "GTA: San Andreas", { "gta-sa.exe", "gta_sa.exe" } },
    gta4 = { "Grand Theft Auto IV", { "Grand Theft Auto IV" }, "Grand Theft Auto IV", { "PlayGTAIV.exe", "LaunchGTAIV.exe" }, wrapper = true },
    gta5 = {
        "Grand Theft Auto V Legacy", { "{5EFC6C07-6B87-43FC-9524-F9E967241741}", "{E01FA564-2094-4833-8F2F-1FFEC6AFCC46}" },
        "Grand Theft Auto V", { "PlayGTAV.exe" }, wrapper = true,
    },
    gta5_gen9 = { "Grand Theft Auto V Enhanced", {}, "GTA V Enhanced", { "PlayGTAV.exe" }, wrapper = true },
    gta3unreal = {
        "Grand Theft Auto III - The Definitive Edition", { "GTA III - Definitive Edition" }, "GTA III - DE",
        { "Gameface\\Binaries\\Win64\\LibertyCity.exe" }, options = "-scCommerceProvider=4", page = TRILOGY,
    },
    gtavcunreal = {
        "Grand Theft Auto: Vice City - The Definitive Edition", { "GTA Vice City - Definitive Edition" }, "GTA Vice City - DE",
        { "Gameface\\Binaries\\Win64\\ViceCity.exe" }, options = "-scCommerceProvider=4", page = TRILOGY,
    },
    gtasaunreal = {
        "Grand Theft Auto: San Andreas - The Definitive Edition", { "GTA San Andreas - Definitive Edition" }, "GTA San Andreas - DE",
        { "Gameface\\Binaries\\Win64\\SanAndreas.exe" }, options = "-scCommerceProvider=4", page = TRILOGY,
    },
    rdr = { "Red Dead Redemption", { "Red Dead Redemption" }, nil, { "RDR.exe" } },
    -- Its program only asks the launcher to start it.
    rdr2 = { "Red Dead Redemption 2", { "Red Dead Redemption 2" }, "Red Dead Redemption 2", { "RDR2.exe" }, launcher = "-minmodeapp=rdr2" },
    lanoire = { "L.A. Noire", { "{915726DF-7891-444A-AA03-0DF1D64F561A}" }, "LANoireMTL", { "LANoire.exe" } },
    mp3 = { "Max Payne 3", { "{1AA94747-3BF6-4237-9E1A-7B3067738FE1}" }, "MP3MTL", { "PlayMaxPayne3.exe" }, wrapper = true },
    bully = { "Bully: Scholarship Edition", { "{A724605D-B399-4304-B8C7-33B3EF7D4677}" }, "Bully", { "Bully.exe" } },
}
-- Parts of other games, and the launcher itself.
local PARTS = { launcher = true, rdr2_sp_steam = true, rdr2_sp_rgl = true, rdr2_sp = true, rdr2_rdo = true, rdr2_sp_epic = true, gtatrilogy = true }

local function launcher()
    for _, place in ipairs({ { UNINSTALL .. "Rockstar Games Launcher", "InstallLocation" }, { FOLDERS .. "Launcher", "InstallFolder" } }) do
        local folder = windows.registry_string(place[1], place[2])
        local program = folder and folder:gsub('"', ""):gsub("\\+$", "") .. "\\Launcher.exe"
        if program and fs.exists(program) then return program end
    end
end

-- The codes of the games of the account, in order, and the ones that this list does not know.
local function owned()
    local folder = (os.getenv("LOCALAPPDATA") or "") .. "\\Rockstar Games\\Launcher"
    local codes, unknown, seen = {}, {}, {}
    for _, entry in ipairs(fs.is_directory(folder) and fs.list(folder) or {}) do
        -- manifest_gta5_gen9_dev_1179.xml: the code, sometimes a branch, and the version.
        local name = tostring(entry.path):match("([^\\/]+)$")
        local code = name and name:lower():match("^manifest_([%w_]-)_%d+%.xml$")
        if code and not GAMES[code] and not PARTS[code] then code = code:gsub("_%l+$", "") end
        if code and not seen[code] then
            seen[code] = true
            if GAMES[code] then codes[#codes + 1] = code elseif not PARTS[code] then unknown[#unknown + 1] = code end
        end
    end
    table.sort(codes)
    table.sort(unknown)
    return codes, unknown
end

-- The program of a game and the folder it is in, or nil if it is not installed.
local function find(game)
    local places = {}
    for _, key in ipairs(game[2]) do places[#places + 1] = { UNINSTALL .. key, "InstallLocation" } end
    if game[3] then places[#places + 1] = { FOLDERS .. game[3], "InstallFolder" } end
    for _, place in ipairs(places) do
        local folder = windows.registry_string(place[1], place[2])
        folder = folder and folder:gsub('"', ""):gsub(",0$", ""):gsub("[\\/]+$", "")
        -- The copies of Steam are Steam's.
        if folder and folder ~= "" and fs.is_directory(folder) and not folder:lower():find("\\steamapps\\", 1, true) then
            local folders = { folder }
            for _, entry in ipairs(fs.list(folder) or {}) do
                if entry.is_directory then folders[#folders + 1] = folder .. "\\" .. tostring(entry.path):match("([^\\/]+)$") end
            end
            for _, inside in ipairs(folders) do
                for _, program in ipairs(game[4]) do
                    if fs.exists(inside .. "\\" .. program) then return inside .. "\\" .. program, inside end
                end
            end
        end
    end
end

-- Leaves the launcher in the page of a game that is not installed. One attempt: "waiting" or "pressed" ask for another one.
function M.show(code)
    local game = GAMES[code]
    if not game or find(game) then return "installed" end
    return picker.select("Rockstar Games Launcher", "Rockstar Games Launcher", game.page or game[1])
end

function M.library()
    local app = launcher()
    if not app then return { available = false, games = {} } end
    local codes, unknown = owned()
    local games = {}
    for _, code in ipairs(codes) do
        local game = GAMES[code]
        local program, folder = find(game)
        local installed, options = program ~= nil, game.options or ""
        if not installed or game.launcher then
            -- The launcher opens, but it does not go to the game by itself: M.show does.
            options = installed and game.launcher or "-enableFullMode -install=" .. code
            program, folder = app, app:match("^(.*)\\")
        elseif game.wrapper then
            options = '-launchTitleInFolder "' .. folder .. '"' .. (fs.exists(folder .. "\\@commandline.txt") and " @commandline.txt" or "")
        end
        games[#games + 1] = {
            key = M.id .. ":" .. code,
            title = game[1],
            images = {},
            installed = installed,
            exe = '"' .. program .. '"',
            folder = '"' .. folder .. '"',
            options = options,
        }
    end
    return { available = true, games = games, note = #unknown > 0 and "Sin reconocer: " .. table.concat(unknown, ", ") or nil }
end

return M
