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

local function split_edition(key)
    for _, edition in ipairs(EDITIONS) do
        local start = key:sub(-#edition - 1) == " " .. edition and #key - #edition
        if start then return (key:sub(1, start - 1):gsub(" the$", "")), edition end
    end
    return key
end

-- The key without the edition: the pictures of another edition are better than none.
function M.loose_key(title)
    return (split_edition(M.key(title)))
end

-- The same game with another name in another launcher.
local ALIASES = {
    ["grand theft auto 5 legacy"] = "grand theft auto 5",
    ["watch dogs legion legion of the dead"] = "watch dogs legion of the dead",
}

-- Two games of different launchers with the same one are repeated. Stricter than for pictures,
-- because one of them is taken away: some editions are another game, made again.
function M.same_key(title)
    local key = M.key(title)
    if ALIASES[key] then return ALIASES[key] end
    local name, edition = split_edition(key)
    local remade = edition == "enhanced edition" or edition == "definitive edition" and (name:find("^mafia") or name:find("^grand theft auto"))
    return remade and key or name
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

return M
