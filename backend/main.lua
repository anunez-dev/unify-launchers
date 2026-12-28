local json = require("json")
local logger = require("logger")
local millennium = require("millennium")

local STORES = { require("ubisoft"), require("epic") }

---@ffi
--- Games of every launcher, as JSON
---@return string
function get_libraries()
    local result = {}
    for _, store in ipairs(STORES) do
        local ok, library, problem = pcall(store.library)
        if not ok then library, problem = nil, "error interno: " .. tostring(library) end
        if problem then logger:error(problem) end
        result[#result + 1] = {
            id = store.id,
            name = store.name,
            available = library ~= nil and library.available,
            problem = problem,
            signed_in = library and library.signed_in,
            sign_in_url = store.sign_in_url,
            code_url = store.code_url,
            games = library and #library.games > 0 and library.games or nil,
        }
    end
    return json.encode(result)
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
    logger:info("Bibliotecas 0.2.1")
    millennium.ready()
end

return { on_load = on_load }
