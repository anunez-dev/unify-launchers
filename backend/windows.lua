-- Registry, protected keys and AES-256-GCM through Windows itself.
local ffi = require("ffi")

ffi.cdef [[
typedef struct { uint32_t size; uint8_t *data; } BIB_BLOB;
typedef struct {
    uint32_t cbSize, dwInfoVersion;
    const uint8_t *pbNonce; uint32_t cbNonce;
    const uint8_t *pbAuthData; uint32_t cbAuthData;
    const uint8_t *pbTag; uint32_t cbTag;
    uint8_t *pbMacContext; uint32_t cbMacContext;
    uint32_t cbAAD; uint64_t cbData; uint32_t dwFlags;
} BIB_AUTH_INFO;
int32_t RegGetValueA(void *key, const char *subkey, const char *value, uint32_t flags, uint32_t *type, void *data, uint32_t *size);
int CryptProtectData(BIB_BLOB *in, const uint16_t *description, void *entropy, void *reserved, void *prompt, uint32_t flags, BIB_BLOB *out);
int CryptUnprotectData(BIB_BLOB *in, void *description, void *entropy, void *reserved, void *prompt, uint32_t flags, BIB_BLOB *out);
void *LocalFree(void *memory);
int32_t BCryptOpenAlgorithmProvider(void **algorithm, const uint16_t *id, const uint16_t *implementation, uint32_t flags);
int32_t BCryptSetProperty(void *object, const uint16_t *property, const void *input, uint32_t size, uint32_t flags);
int32_t BCryptGenerateSymmetricKey(void *algorithm, void **key, void *object, uint32_t object_size, const uint8_t *secret, uint32_t secret_size, uint32_t flags);
int32_t BCryptDecrypt(void *key, const uint8_t *input, uint32_t input_size, void *padding, uint8_t *iv, uint32_t iv_size, uint8_t *output, uint32_t output_size, uint32_t *written, uint32_t flags);
int32_t BCryptDestroyKey(void *key);
int32_t BCryptCloseAlgorithmProvider(void *algorithm, uint32_t flags);
]]

local advapi32, crypt32, bcrypt = ffi.load("advapi32"), ffi.load("crypt32"), ffi.load("bcrypt")
local HKEY_LOCAL_MACHINE = ffi.cast("void *", ffi.cast("intptr_t", ffi.cast("int32_t", 0x80000002)))
local HKEY_CLASSES_ROOT = ffi.cast("void *", ffi.cast("intptr_t", ffi.cast("int32_t", 0x80000000)))
local RRF_RT_REG_SZ, UI_FORBIDDEN = 2, 1

local M = {}

-- "classes" looks among the programs that open each kind of link. A nil value is the default one.
function M.registry_string(subkey, value, classes)
    local buffer, size = ffi.new("char[2048]"), ffi.new("uint32_t[1]", 2048)
    if advapi32.RegGetValueA(classes and HKEY_CLASSES_ROOT or HKEY_LOCAL_MACHINE, subkey, value, RRF_RT_REG_SZ, nil, buffer, size) ~= 0 then return nil end
    local text = ffi.string(buffer)
    return text ~= "" and text or nil
end

-- The program and options that open a page in the person's own browser.
function M.web_page(url)
    return os.getenv("SystemRoot") .. "\\explorer.exe", '"' .. url .. '"'
end

-- Not ffi.new("uint8_t[?]", #text, text): that also copies the final zero, one byte past the end.
local function bytes(text)
    local out = ffi.new("uint8_t[?]", #text + 1)
    ffi.copy(out, text, #text)
    return out
end

local function wide(text)
    local out = ffi.new("uint16_t[?]", #text + 1)
    for i = 1, #text do out[i - 1] = text:byte(i) end
    return out, (#text + 1) * 2
end

local function convert(call, data)
    local input, output = ffi.new("BIB_BLOB"), ffi.new("BIB_BLOB")
    local buffer = bytes(data)
    input.size, input.data = #data, buffer
    if call(input, nil, nil, nil, nil, UI_FORBIDDEN, output) == 0 then return nil end
    local result = ffi.string(output.data, output.size)
    ffi.C.LocalFree(output.data)
    return result
end

-- Only this Windows user can undo it.
function M.protect(data) return convert(crypt32.CryptProtectData, data) end

-- Returns nil if the secret belongs to another user.
function M.unprotect(secret) return convert(crypt32.CryptUnprotectData, secret) end

function M.aes_gcm_decrypt(key, nonce, tag, data)
    local algorithm, handle = ffi.new("void *[1]"), ffi.new("void *[1]")
    if bcrypt.BCryptOpenAlgorithmProvider(algorithm, wide("AES"), nil, 0) ~= 0 then return nil end
    local mode, mode_size = wide("ChainingModeGCM")
    local result
    if bcrypt.BCryptSetProperty(algorithm[0], wide("ChainingMode"), mode, mode_size, 0) == 0
        and bcrypt.BCryptGenerateSymmetricKey(algorithm[0], handle, nil, 0, key, #key, 0) == 0 then
        local info = ffi.new("BIB_AUTH_INFO")
        info.cbSize, info.dwInfoVersion = ffi.sizeof("BIB_AUTH_INFO"), 1
        -- Kept in locals so that they outlive the call.
        local nonce_data, tag_data = bytes(nonce), bytes(tag)
        info.pbNonce, info.cbNonce, info.pbTag, info.cbTag = nonce_data, #nonce, tag_data, #tag
        local output, written = ffi.new("uint8_t[?]", math.max(#data, 1)), ffi.new("uint32_t[1]")
        if bcrypt.BCryptDecrypt(handle[0], data, #data, info, nil, 0, output, #data, written, 0) == 0 then
            result = ffi.string(output, written[0])
        end
        bcrypt.BCryptDestroyKey(handle[0])
    end
    bcrypt.BCryptCloseAlgorithmProvider(algorithm[0], 0)
    return result
end

return M
