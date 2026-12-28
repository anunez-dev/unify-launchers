-- The list of games of a launcher whose session stays in Steam's browser. It holds names and codes, nothing secret.
local fs = require("fs")
local json = require("json")
local millennium = require("millennium")
local reader = require("reader")
local utils = require("utils")

return function(id, name)
    local M = {}
    local data

    local function path()
        return millennium.get_install_path() .. "\\config\\bibliotecas-" .. id .. ".json"
    end

    function M.load()
        if not data then data = reader.table(fs.exists(path()) and utils.read_file(path()) or nil) or {} end
        return data
    end

    -- Returns the problem, if any.
    function M.save(new)
        data = new
        local text = json.encode(data)
        local temporary = path() .. ".new"
        if utils.write_file(temporary, text) then fs.rename(temporary, path()) end
        if utils.read_file(path()) ~= text then return "No se pudo guardar la lista de " .. name .. "." end
    end

    -- The website asked for the password again. The games stay.
    function M.expire()
        M.load().signed_in = false
        return M.save(data)
    end

    function M.remove()
        data = {}
        if fs.exists(path()) then fs.remove(path()) end
        if fs.exists(path()) then return "No se pudo borrar la lista de " .. name .. "." end
    end

    return M
end
