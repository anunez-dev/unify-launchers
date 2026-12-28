-- Names of games: what is not a game, and when two names are the same one.
local M = {}

local LETTERS = {
    ["á"] = "a", ["à"] = "a", ["â"] = "a", ["ä"] = "a", ["ã"] = "a", ["å"] = "a", ["Á"] = "a", ["À"] = "a", ["Ä"] = "a", ["Å"] = "a",
    ["é"] = "e", ["è"] = "e", ["ê"] = "e", ["ë"] = "e", ["É"] = "e", ["È"] = "e", ["í"] = "i", ["ì"] = "i", ["î"] = "i", ["ï"] = "i", ["Í"] = "i",
    ["ó"] = "o", ["ò"] = "o", ["ô"] = "o", ["ö"] = "o", ["õ"] = "o", ["ø"] = "o", ["Ó"] = "o", ["Ö"] = "o", ["ō"] = "o",
    ["ú"] = "u", ["ù"] = "u", ["û"] = "u", ["ü"] = "u", ["Ú"] = "u", ["Ü"] = "u", ["ū"] = "u", ["ñ"] = "n", ["Ñ"] = "n", ["ç"] = "c", ["Ç"] = "c",
    ["’"] = "", ["‘"] = "", ["´"] = "",
}

-- Lowercase words without accents or signs, to search with.
function M.words(title)
    local text = title:gsub("[\194-\244][\128-\191]+", function(letter) return LETTERS[letter] or " " end)
    text = text:lower():gsub("&", " and "):gsub("'", ""):gsub("[^a-z0-9]+", " ")
    return (text:gsub("^ +", ""):gsub(" +$", ""))
end

local ROMAN = { ii = "2", iii = "3", iv = "4", v = "5", vi = "6", vii = "7", viii = "8", ix = "9" }

-- Two titles with the same key are the same game.
function M.key(title)
    return (M.words(title):gsub("%w+", ROMAN))
end

local EDITIONS = {
    "game of the year edition", "goty edition", "goty", "edicion juego del ano", "20 year celebration", "definitive edition", "ultimate edition", "complete edition",
    "legacy edition", "deluxe edition", "celebration edition", "classic edition", "standard edition", "anniversary edition", "enhanced edition", "decapitation edition",
}

-- The key without the edition: the pictures of another edition are better than none.
function M.loose_key(title)
    local key = M.key(title)
    for _, edition in ipairs(EDITIONS) do
        local start = key:sub(-#edition - 1) == " " .. edition and #key - #edition
        if start then return (key:sub(1, start - 1):gsub(" the$", "")) end
    end
    return key
end

-- What may follow the name of a game and still be the same one. In order: the longer ones go first.
local VERSIONS = {
    " edicion .*$", " game of the year edition$", " game of the year$", " goty edition$", " goty$", " spacers choice edition$", " 20 year celebration$",
    " [^ ]+ edition$", " edition$", " directors cut$", " re elected$", " a post nuclear role playing game$",
    " remastered$", " remaster$", " remasterizado$", " remasterizada$", " redux$", " enhanced$", " reloaded$", " legacy$", " classic$", " hd$", " the$",
}
-- What some shops put before the name.
local OWNERS = { "^tom clancys ", "^sid meiers ", "^marvels ", "^the " }
local ALIASES = { ["watch dogs legion legion of the dead"] = "watch dogs legion of the dead" }

-- Two games of different launchers with the same one are repeated, even if one is a newer version of the other.
-- Numbers and subtitles always count: they are what tells the games of a series apart.
function M.same_key(title)
    local key = M.key(title)
    key = ALIASES[key] or key
    -- These were made again from nothing: they are another game with the same name.
    if key == "mafia definitive edition" or key:find("^grand theft auto .*definitive edition$") then return (key:gsub(" ", "")) end
    local before
    repeat
        before = key
        for _, version in ipairs(VERSIONS) do key = key:gsub(version, "") end
    until key == before
    for _, owner in ipairs(OWNERS) do key = key:gsub(owner, "") end
    return (key:gsub(" the ", " "):gsub(" and ", " "):gsub(" ", ""))
end

local NOT_GAMES = {
    "^gog galaxy$", " dev kit$", " devkit$", " mod kit$", " modkit$", " sdk$", " editor$", " dedicated server$",
    " soundtrack$", " ost$", " art ?book$", " world map$", " wallpapers?$", "beta$", " ptr$", " test server$", " public test$",
}

function M.is_game(title)
    local words = M.words(title)
    for _, pattern in ipairs(NOT_GAMES) do
        if words:find(pattern) then return false end
    end
    return true
end

-- The name without its trademarks, or nil.
function M.clean(name)
    if type(name) ~= "string" then return nil end
    name = name:gsub("\194\160", " "):gsub("\194\174", ""):gsub("\226\132\162", ""):match("^%s*(.-)%s*$")
    return name ~= "" and name or nil
end

return M
