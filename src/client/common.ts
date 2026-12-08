/** Guest identity kept in the browser. The token links a player's games together in the database. */
const TOKEN_KEY = 'dolpbrain.token';
const TOKEN_COOKIE = 'dolpbrain_token';
const NAME_KEY = 'dolpbrain.username';
const SESSION_KEY = 'dolpbrain.session';

function safeGet(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function safeSet(key: string, value: string): void {
  try { localStorage.setItem(key, value); } catch { /* private mode: identity lasts for this page only */ }
}

function syncTokenCookie(token: string): void {
  if (typeof document !== 'undefined') {
    document.cookie = `${TOKEN_COOKIE}=${encodeURIComponent(token)}; path=/; SameSite=Lax`;
  }
}

let memoryToken: string | null = null;
function getToken(): string {
  const existing = safeGet(TOKEN_KEY) ?? memoryToken;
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

interface SavedGameSession {
  code: string;
  color: 'white' | 'black';
  gameId: string;
}

function getSavedGameSession(code: string, color: 'white' | 'black'): SavedGameSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedGameSession>;
    if (parsed && parsed.code === code && parsed.color === color && typeof parsed.gameId === 'string' && parsed.gameId) {
      return parsed as SavedGameSession;
    }
    return null;
  } catch {
    return null;
  }
}

function saveGameSession(session: SavedGameSession): void {
  try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(session)); } catch { /* ignore */ }
}

function clearSavedGameSession(): void {
  try { sessionStorage.removeItem(SESSION_KEY); } catch { /* ignore */ }
}

type AppTheme = 'sky-blue-white' | 'black-brown-white';
const THEME_KEY = 'dolpbrain.theme';
const DEFAULT_THEME: AppTheme = 'sky-blue-white';
const THEME_LABELS: Record<AppTheme, string> = {
  'sky-blue-white': 'Sky Blue & White',
  'black-brown-white': 'Black, Brown & White',
};

function getUsername(): string { return safeGet(NAME_KEY) ?? ''; }
function setUsername(name: string): void { safeSet(NAME_KEY, name.trim().slice(0, 32)); }

function normalizeTheme(value: string | null | undefined): AppTheme {
  return value === 'black-brown-white' ? 'black-brown-white' : DEFAULT_THEME;
}

function getTheme(): AppTheme {
  return normalizeTheme(safeGet(THEME_KEY));
}

function applyTheme(theme: AppTheme): AppTheme {
  const resolved = normalizeTheme(theme);
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.dataset.theme = resolved;
  }
  return resolved;
}

function syncThemeDropdownUI(theme: AppTheme): void {
  if (typeof document === 'undefined') return;
  const resolved = normalizeTheme(theme);
  const dropdowns = document.querySelectorAll<HTMLElement>('[data-theme-dropdown]');
  dropdowns.forEach((root) => {
    const label = root.querySelector<HTMLElement>('.theme-trigger-label');
    if (label) label.textContent = THEME_LABELS[resolved];
    const swatch = root.querySelector<HTMLElement>('.theme-trigger-swatch');
    if (swatch) swatch.dataset.swatch = resolved;
    const options = root.querySelectorAll<HTMLElement>('.theme-option');
    options.forEach((opt) => {
      const selected = opt.dataset.themeValue === resolved;
      opt.setAttribute('aria-selected', selected ? 'true' : 'false');
      opt.classList.toggle('is-selected', selected);
    });
  });
}

function setTheme(theme: AppTheme): AppTheme {
  const resolved = applyTheme(theme);
  safeSet(THEME_KEY, resolved);
  syncThemeDropdownUI(resolved);
  return resolved;
}

function initThemeDropdowns(): void {
  if (typeof document === 'undefined') return;
  const dropdowns = document.querySelectorAll<HTMLElement>('[data-theme-dropdown]');
  dropdowns.forEach((root) => {
    if (root.dataset.themeBound === '1') return;
    root.dataset.themeBound = '1';

    const trigger = root.querySelector<HTMLButtonElement>('.theme-trigger');
    const menu = root.querySelector<HTMLElement>('.theme-menu');
    const options = Array.from(root.querySelectorAll<HTMLButtonElement>('.theme-option'));
    if (!trigger || !menu || options.length === 0) return;

    const isOpen = (): boolean => !menu.hidden;

    const closeMenu = (restoreFocus = false): void => {
      if (!isOpen()) return;
      menu.hidden = true;
      root.classList.remove('is-open');
      trigger.setAttribute('aria-expanded', 'false');
      if (restoreFocus) trigger.focus();
    };

    const focusOptionAt = (idx: number): void => {
      const target = options[(idx + options.length) % options.length];
      if (target) target.focus();
    };

    const getSelectedIndex = (): number => {
      const current = getTheme();
      const idx = options.findIndex(o => o.dataset.themeValue === current);
      return idx >= 0 ? idx : 0;
    };

    const openMenu = (focusMode: 'selected' | 'first' | 'last' | 'none' = 'none'): void => {
      menu.hidden = false;
      root.classList.add('is-open');
      trigger.setAttribute('aria-expanded', 'true');
      if (focusMode === 'first') focusOptionAt(0);
      else if (focusMode === 'last') focusOptionAt(options.length - 1);
      else if (focusMode === 'selected') focusOptionAt(getSelectedIndex());
    };

    trigger.addEventListener('click', (e) => {
      e.stopPropagation();
      if (isOpen()) {
        closeMenu(false);
      } else {
        openMenu('none');
      }
    });

    trigger.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (isOpen()) closeMenu(false);
        else openMenu('selected');
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (!isOpen()) openMenu('selected');
        else focusOptionAt(getSelectedIndex() + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (!isOpen()) openMenu('selected');
        else focusOptionAt(getSelectedIndex() - 1);
      } else if (e.key === 'Escape' && isOpen()) {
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
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          focusOptionAt(idx - 1);
        } else if (e.key === 'Home') {
          e.preventDefault();
          focusOptionAt(0);
        } else if (e.key === 'End') {
          e.preventDefault();
          focusOptionAt(options.length - 1);
        } else if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          setTheme(normalizeTheme(opt.dataset.themeValue));
          closeMenu(true);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          closeMenu(true);
        } else if (e.key === 'Tab') {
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
  } else {
    initThemeDropdowns();
  }
}
