-- EA: the account says what games it has. The person signs in on EA's page, inside Steam's browser, and the session stays there:
-- here comes a pass that ends in a few hours, used once and never written down. What is installed is in Windows' registry.
local fs = require("fs")
local http = require("http")
local json = require("json")
local reader = require("reader")
local titles = require("titles")
local utils = require("utils")
local windows = require("windows")

local M = { id = "ea", name = "EA", page_session = true, sign_in_url = "https://accounts.ea.com/" }

local saved = require("saved")(M.id, M.name)
M.expire, M.sign_out = saved.expire, saved.remove

local APP_PAGE = "https://www.ea.com/ea-app"
local SERVICE = "https://service-aggregation-layer.juno.ea.com/graphql?query="
local OWNED = [[query{me{ownedGameProducts(storefronts:[EA,STEAM,EPIC] locale:"DEFAULT" paging:{limit:9999,next:null} productFound:true ]]
    .. [[orderBy:{field:NAME,direction:ASC} downloadableOnly:false entitlementEnabled:true platforms:[PC])]]
    .. [[{items{id:originOfferId product{name downloadable gameSlug baseItem(availabilities:[VISIBLE]){gameType}}}}}}]]
local DETAILS = [[query{legacyOffers(offerIds:%s,locale:"DEFAULT"){offerId:id contentId displayName displayType installCheckOverride executePathOverride}}]]
local OFFERS_PER_REQUEST = 40
local EXTRAS = { addon = true, expansion = true, dlc = true, extracontent = true }

local function text(value) return type(value) == "string" and value ~= "" and value or nil end
local function each(value) return ipairs(type(value) == "table" and value or {}) end
local function field(value, name) return type(value) == "table" and value[name] or nil end

-- Returns the data, or nil and the problem.
local function ask(query, pass)
    local headers = { ["x-client-id"] = "EAX-JUNO-CLIENT", Authorization = pass and "Bearer " .. pass or nil }
    local response, problem = http.request(SERVICE .. utils.url_encode(query), { method = "GET", headers = headers, user_agent = "Unify Launchers", timeout = 30 })
    if not response then return nil, "EA no responde: " .. tostring(problem) end
    local answer = reader.table(response.body)
    local data = field(answer, "data")
    if response.status == 200 and type(data) == "table" then return data end
    local first = field(field(answer, "errors"), 1)
    local detail = field(field(first, "extensions"), "code") or field(first, "message") or "sin detalle"
    return nil, "EA respondió con el error " .. tostring(response.status) .. " (" .. tostring(detail):sub(1, 100) .. ")."
end

local function is_extra(kind)
    return EXTRAS[(text(kind) or ""):gsub("[_ ]", ""):lower()] == true
end

local function read_offers(ids)
    local offers = {}
    for first = 1, #ids, OFFERS_PER_REQUEST do
        local some = {}
        for i = first, math.min(first + OFFERS_PER_REQUEST - 1, #ids) do some[#some + 1] = ids[i] end
        local data, problem = ask((DETAILS:gsub("%%s", function() return json.encode(some) end)))
        if not data then return nil, problem end
        for _, offer in each(data.legacyOffers) do
            if text(field(offer, "offerId")) then offers[offer.offerId] = offer end
        end
    end
    return offers
end

function M.sign_in(pass)
    if type(pass) ~= "string" or #pass > 8192 or not pass:find("^[%w%-_%.~%+/=:]+$") then return "EA no entregó un permiso válido." end
    local data, problem = ask(OWNED, pass)
    if not data then return problem end
    local items = field(field(data.me, "ownedGameProducts"), "items")
    if type(items) ~= "table" then return "EA entregó una lista que no se entiende." end

    local owned, ids, known = {}, {}, {}
    for _, item in ipairs(items) do
        local id = text(field(item, "id"))
        if id and id:find("^[%w%.:_@%-]+$") and not known[id] then
            known[id] = true
            local product = type(item.product) == "table" and item.product or {}
            owned[#owned + 1] = { id = id, name = product.name, slug = text(product.gameSlug), kind = field(product.baseItem, "gameType"), last = product.downloadable ~= true }
            ids[#ids + 1] = id
        end
    end
    local offers
    offers, problem = read_offers(ids)
    if not offers then return problem end

    -- Some editions do not say how to know if they are installed, but another one of the same game does.
    local checks = {}
    for _, item in ipairs(owned) do
        local offer = offers[item.id] or {}
        item.check = text(offer.installCheckOverride) or text(offer.executePathOverride)
        if item.slug and item.check then checks[item.slug] = checks[item.slug] or item.check end
    end
    -- The same copy stands for a game every time.
    table.sort(owned, function(a, b)
        if a.last ~= b.last then return b.last end
        return a.id < b.id
    end)
    local games, seen = {}, {}
    for _, item in ipairs(owned) do
        local offer = offers[item.id] or {}
        local title = titles.clean(offer.displayName) or titles.clean(item.name)
        if title and not is_extra(offer.displayType) and not is_extra(item.kind) and not seen[title:lower()] then
            seen[title:lower()] = true
            games[#games + 1] = { id = item.id, title = title, content = text(offer.contentId), check = item.check or item.slug and checks[item.slug] }
        end
    end
    table.sort(games, function(a, b) return a.title:lower() < b.title:lower() end)
    return saved.save({ signed_in = true, games = games })
end

-- "[HKEY_LOCAL_MACHINE\SOFTWARE\EA Games\Battlefield 3\Install Dir]\bf3.exe" is the folder kept there, and a file inside.
local function is_installed(check)
    local key, value, file = (check or ""):match("^%[HKEY_LOCAL_MACHINE\\(.+)\\([^\\%]]+)%][\\/]*(.*)$")
    if not key then return check ~= nil and check:find("^%a:\\") ~= nil and fs.exists(check) end
    local folder = windows.registry_string(key, value) or windows.registry_string((key:gsub("^[Ss][Oo][Ff][Tt][Ww][Aa][Rr][Ee]\\", "SOFTWARE\\WOW6432Node\\")), value)
    folder = folder and folder:gsub('"', ""):gsub("[\\/]+$", "")
    if not folder or folder == "" or not fs.exists(folder) then return false end
    if file == "" or fs.exists(folder .. "\\" .. file:gsub("/", "\\")) then return true end
    -- An update can rename that file. The game's own data tells which programs it has.
    local data = folder .. "\\__Installer\\installerdata.xml"
    local list = fs.exists(data) and utils.read_file(data) or ""
    for program in list:gsub("%z", ""):gmatch("<filePath>%s*%[[^%]]*%][\\/]*([^<]-)%s*</filePath>") do
        if program ~= "" and fs.exists(folder .. "\\" .. program:gsub("/", "\\")) then return true end
    end
    return false
end

function M.library()
    local data = saved.load()
    local command = windows.registry_string("origin2\\shell\\open\\command", nil, true)
    local app = command and (command:match('^"([^"]+)"') or command:match("^(.-%.[Ee][Xx][Ee])"))
    app = app and fs.exists(app) and app or nil
    local games = {}
    for _, game in each(data.games) do
        local installed = app ~= nil and is_installed(game.check)
        local program, options = app, nil
        if not app then
            program, options = windows.web_page(APP_PAGE)
        elseif installed then
            options = '"origin2://game/launch?offerIds=' .. (game.content or game.id) .. '"'
        else
            -- The EA app has no order to start a download: this is the page with its button.
            options = '"origin2://library/open?offerIds=' .. game.id .. '"'
        end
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
    return { available = true, signed_in = data.signed_in == true, games = games, note = not app and "Falta instalar la EA app" or nil }
end

return M
