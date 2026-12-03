"use strict";
const TOKEN_KEY = 'dolpbrain.token';
const NAME_KEY = 'dolpbrain.username';
function safeGet(key) {
    try {
        return localStorage.getItem(key);
    }
    catch {
        return null;
    }
}
function safeSet(key, value) {
    try {
        localStorage.setItem(key, value);
    }
    catch { }
}
let memoryToken = null;
function getToken() {
    var _a;
    const existing = (_a = safeGet(TOKEN_KEY)) !== null && _a !== void 0 ? _a : memoryToken;
    if (existing)
        return existing;
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    const token = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
    memoryToken = token;
    safeSet(TOKEN_KEY, token);
    return token;
}
function getUsername() { var _a; return (_a = safeGet(NAME_KEY)) !== null && _a !== void 0 ? _a : ''; }
function setUsername(name) { safeSet(NAME_KEY, name.trim().slice(0, 32)); }
