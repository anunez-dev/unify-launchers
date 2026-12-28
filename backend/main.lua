local json = require("json")
local logger = require("logger")
local millennium = require("millennium")

local STORES = { require("ubisoft") }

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
            games = library and #library.games > 0 and library.games or nil,
        }
    end
    return json.encode(result)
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
    logger:info("Bibliotecas 0.1.1")
    millennium.ready()
end

return { on_load = on_load }
