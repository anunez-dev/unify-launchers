-- Epic Games: the library comes from the account, with the sign-in that Legendary uses. What is installed comes from the launcher's own list.
local fs = require("fs")
local http = require("http")
local json = require("json")
local millennium = require("millennium")
local reader = require("reader")
local utils = require("utils")
local windows = require("windows")

local M = { id = "epic", name = "Epic Games", general = true }

-- Public identity of Epic's launcher, the same for everybody.
local CLIENT = { user = "34a02cf8f4414e29b15921876da36f9a", pass = "daafbccc737745039dffe53d94fc76cf" }
local ACCOUNT = "https://account-public-service-prod03.ol.epicgames.com/account/api/oauth/"
local LIBRARY = "https://library-service.live.use1a.on.epicgames.com/library/api/public/items?includeMetadata=true"
local CATALOG = "https://catalog-public-service-prod06.ol.epicgames.com/catalog/api/shared/bulk/items?country=US&locale=es-ES&includeMainGameDetails=true"
local ITEMS_PER_REQUEST = 50
local EXPIRED = "La sesión de Epic ha caducado. Vuelve a iniciar sesión."

M.sign_in_url = "https://www.epicgames.com/id/login?redirectUrl="
    .. utils.url_encode("https://www.epicgames.com/id/api/redirect?clientId=" .. CLIENT.user .. "&responseType=code")
M.code_url = "https://www.epicgames.com/id/api/redirect"

-- The session and the list of games, in one file that only this Windows user can read.
local saved

local function path()
    return millennium.get_install_path() .. "\\config\\bibliotecas-epic.dat"
end

local function load()
    if saved then return saved end
    saved = {}
    if fs.exists(path()) then
        local secret = utils.read_file(path())
        saved = reader.table(secret and windows.unprotect(secret)) or saved
    end
    return saved
end

local function save()
    local secret = windows.protect(json.encode(saved))
    local new = path() .. ".new"
    if not secret or not utils.write_file(new, secret) then return false end
    fs.rename(new, path())
    return utils.read_file(path()) == secret
end

-- Returns the decoded answer, or nil, the problem and whether Epic refused the session.
local function request(url, options)
    options.user_agent = "Bibliotecas"
    local response, problem = http.request(url, options)
    if not response then return nil, "Epic no responde: " .. tostring(problem) end
    local data = reader.table(response.body)
    if response.status == 200 and data then return data end
    data = data or {}
    return nil, "Epic respondió con el error " .. response.status .. " (" .. tostring(data.errorCode or "sin detalle") .. ")",
        response.status == 400 or response.status == 401, data
end

-- Leaves the new session on disk before anything else: the previous one stops working.
local function open_session(grant)
    local session, problem, refused, detail = request(ACCOUNT .. "token", {
        method = "POST",
        data = grant .. "&token_type=eg1",
        auth = CLIENT,
        headers = { ["Content-Type"] = "application/x-www-form-urlencoded" },
    })
    if not session then return nil, problem, refused, detail end
    if type(session.access_token) ~= "string" or type(session.refresh_token) ~= "string" then return nil, "Epic no entregó una sesión." end
    local data = load()
    if data.account ~= session.account_id then data.games = nil end
    data.account, data.token = session.account_id, session.refresh_token
    if not save() then return nil, "No se pudo guardar la sesión de Epic." end
    return session.access_token
end

local function renew()
    local token, problem, refused = open_session("grant_type=refresh_token&refresh_token=" .. utils.url_encode(load().token))
    if not token and refused then
        saved.token = nil
        save()
        return nil, EXPIRED
    end
    return token, problem
end

local function owned(headers)
    local records, cursor = {}, nil
    repeat
        local page, problem = request(LIBRARY .. (cursor and "&cursor=" .. utils.url_encode(cursor) or ""), { headers = headers })
        if not page then return nil, problem end
        if type(page.records) ~= "table" then return nil, "Epic entregó una biblioteca que no se entiende." end
        for _, record in ipairs(page.records) do records[#records + 1] = record end
        local next_cursor = type(page.responseMetadata) == "table" and page.responseMetadata.nextCursor
        next_cursor = type(next_cursor) == "string" and next_cursor ~= "" and next_cursor or nil
        if next_cursor == cursor then break end
        cursor = next_cursor
    until not cursor
    return records
end

local function each(value)
    return ipairs(type(value) == "table" and value or {})
end

-- Games and programs that run on Windows: not their extras, nor what is only for phones or Mac.
local function is_game(item, app)
    if type(item.title) ~= "string" or type(item.mainGameItem) == "table" then return false end
    local kind = false
    for _, category in each(item.categories) do
        if category.path == "addons" or category.path == "digitalextras" then return false end
        kind = kind or category.path == "games" or category.path == "applications"
    end
    if not kind then return false end
    local known, windows_too = false, false
    for _, release in each(item.releaseInfo) do
        if release.appId == app then
            for _, platform in each(release.platform) do
                known = true
                windows_too = windows_too or platform == "Windows" or platform == "Win32"
            end
        end
    end
    return windows_too or not known
end

local function picture(images, size, ...)
    for _, kind in ipairs({ ... }) do
        for _, image in each(images) do
            if image.type == kind and type(image.url) == "string" then
                local url = image.url:gsub("^http://", "https://"):gsub(" ", "%%20")
                if size and url:find("^https://cdn1%.epicgames%.com/[^?]+$") then url = url .. "?resize=1&" .. size end
                return url
            end
        end
    end
end

local function describe(record, item)
    return {
        app = record.appName,
        title = item.title:match("^%s*(.-)%s*$"),
        images = {
            capsule = picture(item.keyImages, "w=600&h=800", "DieselGameBoxTall", "OfferImageTall", "DieselGameBox"),
            hero = picture(item.keyImages, "w=1920&h=1080", "DieselGameBox", "OfferImageWide", "DieselStoreFrontWide", "DieselGameBoxTall"),
            logo = picture(item.keyImages, nil, "DieselGameBoxLogo"),
        },
    }
end

local function read_games(token)
    local headers = { Authorization = "bearer " .. token }
    local records, problem = owned(headers)
    if not records then return nil, problem end

    local wanted, ids, seen, asked = {}, {}, {}, {}
    for _, record in ipairs(records) do
        local app, id = record.appName, record.catalogItemId
        if type(app) == "string" and type(id) == "string" and record.namespace ~= "ue" and record.sandboxType ~= "PRIVATE" and not seen[app] then
            seen[app] = true
            wanted[#wanted + 1] = record
            if not asked[id] then
                asked[id] = true
                ids[#ids + 1] = id
            end
        end
    end

    local items = {}
    for first = 1, #ids, ITEMS_PER_REQUEST do
        local url = { CATALOG }
        for i = first, math.min(first + ITEMS_PER_REQUEST - 1, #ids) do url[#url + 1] = "id=" .. utils.url_encode(ids[i]) end
        local page
        page, problem = request(table.concat(url, "&"), { headers = headers })
        if not page then return nil, problem end
        for id, item in pairs(page) do items[id] = item end
    end

    local games = {}
    for _, record in ipairs(wanted) do
        local item = items[record.catalogItemId]
        if type(item) == "table" and is_game(item, record.appName) then games[#games + 1] = describe(record, item) end
    end
    table.sort(games, function(a, b) return a.title:lower() < b.title:lower() end)
    return games
end

-- The launcher adds a line for every change: the last one of each installation counts.
local function installed_apps()
    local text = utils.read_file(os.getenv("LOCALAPPDATA") .. "\\com.epicgames.eglv2\\installations.jsonl")
    local latest, apps = {}, {}
    for line in (text or ""):gmatch("[^\r\n]+") do
        local entry = reader.table(line)
        if entry and entry.installationId then latest[entry.installationId] = entry end
    end
    for _, entry in pairs(latest) do
        -- An update leaves "complete" at false, but the game already has a version.
        local ready = entry.complete == true or type(entry.version) == "string"
        if ready and type(entry.artifactId) == "string" and type(entry.dir) == "string" then
            local program = type(entry.launchExecutable) == "string" and entry.launchExecutable or ""
            apps[entry.artifactId] = fs.exists(entry.dir .. "\\" .. program:gsub("/", "\\"))
        end
    end
    return apps
end

function M.sign_in(code)
    if type(code) ~= "string" or not code:find("^%w+$") then return "Epic no entregó un código válido." end
    local token, problem, _, detail = open_session("grant_type=authorization_code&code=" .. code)
    if token then return nil end
    -- Epic wants something first, such as accepting new terms.
    local url = type(detail) == "table" and detail.continuationUrl
    if type(url) == "string" and url:find("^https://www%.epicgames%.com/") then return "Epic pide completar antes un paso en tu cuenta.", url end
    return problem
end

function M.sign_out()
    local token = load().token and renew()
    if token then http.request(ACCOUNT .. "sessions/kill/" .. token, { method = "DELETE", headers = { Authorization = "bearer " .. token } }) end
    saved = {}
    if fs.exists(path()) then fs.remove(path()) end
    if fs.exists(path()) then return "No se pudo borrar la sesión de Epic." end
end

-- Reads the account again. Without a session it does nothing.
function M.update()
    if not load().token then return nil end
    local token, problem = renew()
    if not token then return problem end
    local games
    games, problem = read_games(token)
    if not games then return problem end
    saved.games = games
    if not save() then return "No se pudo guardar la lista de Epic." end
end

function M.library()
    local command = windows.registry_string("com.epicgames.launcher\\shell\\open\\command", nil, true)
    local exe = command and command:match('^"([^"]+)"')
    if not exe or not fs.exists(exe) then return { available = false, games = {} } end
    local data = load()
    local apps, games = installed_apps(), {}
    for _, game in each(data.games) do
        local installed = apps[game.app] == true
        games[#games + 1] = {
            key = M.id .. ":" .. game.app,
            title = game.title,
            images = game.images,
            installed = installed,
            exe = '"' .. exe .. '"',
            folder = '"' .. exe:match("^(.*)\\") .. '"',
            options = "com.epicgames.launcher://apps/" .. utils.url_encode(game.app) .. (installed and "?action=launch&silent=true" or "?action=install"),
        }
    end
    return { available = true, signed_in = data.token ~= nil, games = games }
end

return M
