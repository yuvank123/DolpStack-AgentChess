"use strict";
const TOKEN_KEY = 'dolpbrain.token';
const TOKEN_COOKIE = 'dolpbrain_token';
const NAME_KEY = 'dolpbrain.username';
const SESSION_KEY = 'dolpbrain.session';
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
function syncTokenCookie(token) {
    if (typeof document !== 'undefined') {
        document.cookie = `${TOKEN_COOKIE}=${encodeURIComponent(token)}; path=/; SameSite=Lax`;
    }
}
let memoryToken = null;
function getToken() {
    var _a;
    const existing = (_a = safeGet(TOKEN_KEY)) !== null && _a !== void 0 ? _a : memoryToken;
    if (existing) {
        syncTokenCookie(existing);
        return existing;
    }
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    const token = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
    memoryToken = token;
    safeSet(TOKEN_KEY, token);
    syncTokenCookie(token);
    return token;
}
function getSavedGameSession(code, color) {
    try {
        const raw = sessionStorage.getItem(SESSION_KEY);
        if (!raw)
            return null;
        const parsed = JSON.parse(raw);
        if (parsed && parsed.code === code && parsed.color === color && typeof parsed.gameId === 'string' && parsed.gameId) {
            return parsed;
        }
        return null;
    }
    catch {
        return null;
    }
}
function saveGameSession(session) {
    try {
        sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    }
    catch { }
}
function clearSavedGameSession() {
    try {
        sessionStorage.removeItem(SESSION_KEY);
    }
    catch { }
}
const THEME_KEY = 'dolpbrain.theme';
const DEFAULT_THEME = 'sky-blue-white';
const THEME_LABELS = {
    'sky-blue-white': 'Sky Blue & White',
    'black-brown-white': 'Black, Brown & White',
};
function getUsername() { var _a; return (_a = safeGet(NAME_KEY)) !== null && _a !== void 0 ? _a : ''; }
function setUsername(name) { safeSet(NAME_KEY, name.trim().slice(0, 32)); }
function normalizeTheme(value) {
    return value === 'black-brown-white' ? 'black-brown-white' : DEFAULT_THEME;
}
function getTheme() {
    return normalizeTheme(safeGet(THEME_KEY));
}
function applyTheme(theme) {
    const resolved = normalizeTheme(theme);
    if (typeof document !== 'undefined' && document.documentElement) {
        document.documentElement.dataset.theme = resolved;
    }
    return resolved;
}
function syncThemeDropdownUI(theme) {
    if (typeof document === 'undefined')
        return;
    const resolved = normalizeTheme(theme);
    const dropdowns = document.querySelectorAll('[data-theme-dropdown]');
    dropdowns.forEach((root) => {
        const label = root.querySelector('.theme-trigger-label');
        if (label)
            label.textContent = THEME_LABELS[resolved];
        const swatch = root.querySelector('.theme-trigger-swatch');
        if (swatch)
            swatch.dataset.swatch = resolved;
        const options = root.querySelectorAll('.theme-option');
        options.forEach((opt) => {
            const selected = opt.dataset.themeValue === resolved;
            opt.setAttribute('aria-selected', selected ? 'true' : 'false');
            opt.classList.toggle('is-selected', selected);
        });
    });
}
function setTheme(theme) {
    const resolved = applyTheme(theme);
    safeSet(THEME_KEY, resolved);
    syncThemeDropdownUI(resolved);
    return resolved;
}
function initThemeDropdowns() {
    if (typeof document === 'undefined')
        return;
    const dropdowns = document.querySelectorAll('[data-theme-dropdown]');
    dropdowns.forEach((root) => {
        if (root.dataset.themeBound === '1')
            return;
        root.dataset.themeBound = '1';
        const trigger = root.querySelector('.theme-trigger');
        const menu = root.querySelector('.theme-menu');
        const options = Array.from(root.querySelectorAll('.theme-option'));
        if (!trigger || !menu || options.length === 0)
            return;
        const isOpen = () => !menu.hidden;
        const closeMenu = (restoreFocus = false) => {
            if (!isOpen())
                return;
            menu.hidden = true;
            root.classList.remove('is-open');
            trigger.setAttribute('aria-expanded', 'false');
            if (restoreFocus)
                trigger.focus();
        };
        const focusOptionAt = (idx) => {
            const target = options[(idx + options.length) % options.length];
            if (target)
                target.focus();
        };
        const getSelectedIndex = () => {
            const current = getTheme();
            const idx = options.findIndex(o => o.dataset.themeValue === current);
            return idx >= 0 ? idx : 0;
        };
        const openMenu = (focusMode = 'none') => {
            menu.hidden = false;
            root.classList.add('is-open');
            trigger.setAttribute('aria-expanded', 'true');
            if (focusMode === 'first')
                focusOptionAt(0);
            else if (focusMode === 'last')
                focusOptionAt(options.length - 1);
            else if (focusMode === 'selected')
                focusOptionAt(getSelectedIndex());
        };
        trigger.addEventListener('click', (e) => {
            e.stopPropagation();
            if (isOpen()) {
                closeMenu(false);
            }
            else {
                openMenu('none');
            }
        });
        trigger.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                if (isOpen())
                    closeMenu(false);
                else
                    openMenu('selected');
            }
            else if (e.key === 'ArrowDown') {
                e.preventDefault();
                if (!isOpen())
                    openMenu('selected');
                else
                    focusOptionAt(getSelectedIndex() + 1);
            }
            else if (e.key === 'ArrowUp') {
                e.preventDefault();
                if (!isOpen())
                    openMenu('selected');
                else
                    focusOptionAt(getSelectedIndex() - 1);
            }
            else if (e.key === 'Escape' && isOpen()) {
                e.preventDefault();
                closeMenu(true);
            }
        });
        options.forEach((opt, idx) => {
            opt.addEventListener('click', (e) => {
                e.stopPropagation();
                setTheme(normalizeTheme(opt.dataset.themeValue));
                closeMenu(false);
            });
            opt.addEventListener('keydown', (e) => {
                if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    focusOptionAt(idx + 1);
                }
                else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    focusOptionAt(idx - 1);
                }
                else if (e.key === 'Home') {
                    e.preventDefault();
                    focusOptionAt(0);
                }
                else if (e.key === 'End') {
                    e.preventDefault();
                    focusOptionAt(options.length - 1);
                }
                else if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setTheme(normalizeTheme(opt.dataset.themeValue));
                    closeMenu(true);
                }
                else if (e.key === 'Escape') {
                    e.preventDefault();
                    closeMenu(true);
                }
                else if (e.key === 'Tab') {
                    closeMenu(false);
                }
            });
        });
        document.addEventListener('pointerdown', (e) => {
            if (isOpen() && e.target instanceof Node && !root.contains(e.target)) {
                closeMenu(false);
            }
        });
    });
    syncThemeDropdownUI(getTheme());
}
applyTheme(getTheme());
const bootStoredToken = safeGet(TOKEN_KEY);
if (bootStoredToken) {
    syncTokenCookie(bootStoredToken);
}
if (typeof window !== 'undefined') {
    window.addEventListener('storage', (e) => {
        if (e.key === THEME_KEY) {
            const next = applyTheme(normalizeTheme(e.newValue));
            syncThemeDropdownUI(next);
        }
    });
}
if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initThemeDropdowns);
    }
    else {
        initThemeDropdowns();
    }
}
