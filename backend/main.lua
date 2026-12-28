local json = require("json")
local logger = require("logger")
local millennium = require("millennium")
local art = require("art")
local reader = require("reader")
local titles = require("titles")

local STORES = { require("ubisoft"), require("epic"), require("battlenet"), require("ea"), require("rockstar") }

-- Apart, so that the ones already added can be taken away.
local function split(games)
    local real, hidden = {}, {}
    for _, game in ipairs(games) do
        game.same = titles.same_key(game.title)
        if titles.is_game(game.title) then real[#real + 1] = game else hidden[#hidden + 1] = game.key end
    end
    return #real > 0 and real or nil, #hidden > 0 and hidden or nil
end

---@ffi
--- Games of every launcher, as JSON
---@return string
function get_libraries()
    local result = {}
    for _, store in ipairs(STORES) do
        local ok, library, problem = pcall(store.library)
        if not ok then library, problem = nil, "error interno: " .. tostring(library) end
        if problem then logger:error(problem) end
        local games, hidden = split(library and library.games or {})
        result[#result + 1] = {
            id = store.id,
            name = store.name,
            available = library ~= nil and library.available,
            problem = problem,
            signed_in = library and library.signed_in,
            sign_in_url = store.sign_in_url,
            code_url = store.code_url,
            games = games,
            hidden = hidden,
            general = store.general,
            page_session = store.page_session,
            note = library and library.note,
        }
    end
    return json.encode(result)
end

---@ffi
--- For each name, what it has in common with the same game in another launcher
---@param names string JSON list
---@return string
function same_keys(names)
    local keys = {}
    for _, name in ipairs(reader.table(names) or {}) do keys[#keys + 1] = titles.same_key(tostring(name)) end
    return json.encode({ keys = #keys > 0 and keys or nil })
end

-- Runs one function of a launcher. What it returns is a problem, and maybe the page that solves it.
local function run(store, name, ...)
    local ok, problem, url = pcall(store[name], ...)
    if not ok then problem = "error interno: " .. tostring(problem) end
    if problem then logger:error(store.name .. ": " .. problem) end
    return problem, url
end

local function answer(id, name, ...)
    for _, store in ipairs(STORES) do
        if store.id == id and store[name] then
            local problem, url = run(store, name, ...)
            return json.encode({ ok = problem == nil, problem = problem, url = url })
        end
    end
    return json.encode({ ok = false, problem = "Launcher desconocido." })
end

---@ffi
--- Turns the code that the launcher's page hands over into a session
---@param id string
---@param code string
---@return string
function sign_in(id, code)
    return answer(id, "sign_in", code)
end

---@ffi
---@param id string
---@return string
function sign_out(id)
    return answer(id, "sign_out")
end

---@ffi
--- The website of that launcher no longer has the session
---@param id string
---@return string
function expire(id)
    return answer(id, "expire")
end

---@ffi
--- Asks the accounts for their games again. Returns the problems, as a JSON list
---@return string
function update_libraries()
    local problems = {}
    for _, store in ipairs(STORES) do
        if store.update then problems[#problems + 1] = run(store, "update") end
    end
    return json.encode({ problems = #problems > 0 and problems or nil, ok = #problems == 0 })
end

---@ffi
--- Pictures for a few games at a time
---@param games string JSON list of { key, title }
---@return string
function find_art(games)
    local ok, found = pcall(art.find, json.decode(games))
    if not ok then logger:error("Imágenes: " .. tostring(found)) end
    return json.encode({ found = ok and next(found) and found or nil })
end

---@ffi
--- A picture in base64, or nothing
---@param url string
---@return string
function download_image(url)
    return art.download(url) or ""
end

---@ffi
---@param appid string
---@param data string PNG in base64
---@return string path of the file, or nothing
function save_icon(appid, data)
    return art.save_icon(appid, data) or ""
end

---@ffi
---@param appid string
---@return boolean
function remove_icon(appid)
    art.remove_icon(appid)
    return true
end

---@ffi
---@return boolean
function has_art_key()
    return art.has_key()
end

---@ffi
--- An empty key takes it away
---@param key string
---@return string
function save_art_key(key)
    local problem = art.save_key(key)
    return json.encode({ ok = problem == nil, problem = problem })
end

---@ffi
--- Leaves the launcher that has just been opened in the page of that game. One attempt
---@param key string
---@return string "waiting" or "pressed" if it has to be tried again
function show_game(key)
    local id, code = key:match("^(%w+):(.+)$")
    for _, store in ipairs(STORES) do
        if store.id == id and store.show then
            local ok, result = pcall(store.show, code)
            if not ok then logger:error(store.name .. ": " .. tostring(result)) end
            return ok and result or "failed"
        end
    end
    return "unknown"
end

---@ffi
--- Shortcuts created by this plugin, as saved by the frontend
---@return string
function load_state()
    local state = millennium.config.get("state")
    -- Millennium may have turned the text into a table.
    if type(state) == "table" then return json.encode(state) end
    return type(state) == "string" and state or ""
end

---@ffi
---@param state string
---@return boolean
function save_state(state)
    return millennium.config.set("state", state) == true
end

local function on_load()
    logger:info("Bibliotecas 0.9.1")
    millennium.ready()
end

return { on_load = on_load }
