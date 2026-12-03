/** Guest identity kept in the browser. The token links a player's games together in the database. */
const TOKEN_KEY = 'dolpbrain.token';
const NAME_KEY = 'dolpbrain.username';

function safeGet(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function safeSet(key: string, value: string): void {
  try { localStorage.setItem(key, value); } catch { /* private mode: identity lasts for this page only */ }
}

let memoryToken: string | null = null;
function getToken(): string {
  const existing = safeGet(TOKEN_KEY) ?? memoryToken;
  if (existing) return existing;
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const token = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  memoryToken = token;
  safeSet(TOKEN_KEY, token);
  return token;
}

function getUsername(): string { return safeGet(NAME_KEY) ?? ''; }
function setUsername(name: string): void { safeSet(NAME_KEY, name.trim().slice(0, 32)); }
