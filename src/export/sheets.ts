import crypto from 'crypto';
import fs from 'fs';
import type { Pool } from 'pg';
import { DATASETS } from './datasets';
import { rows } from './files';

export interface SheetsConfig { serviceAccount: string; sheetId: string }
export const sheetsConfigured = (c: SheetsConfig) => !!(c.serviceAccount && c.sheetId);

interface ServiceAccountKey { client_email: string; private_key: string; token_uri?: string }

const BATCH_ROWS = 5_000;
const MAX_CELL = 49_000;            // Sheets cell limit is 50,000 chars
const MAX_CELLS = 10_000_000;       // Sheets limit per spreadsheet
const API = () => process.env.GOOGLE_SHEETS_API_BASE ?? 'https://sheets.googleapis.com/v4/spreadsheets';

function loadKey(src: string): ServiceAccountKey {
  const raw = src.trim().startsWith('{') ? src : fs.readFileSync(src, 'utf8');
  const key = JSON.parse(raw) as ServiceAccountKey;
  if (!key.client_email || !key.private_key) throw new Error('Service account JSON must contain client_email and private_key');
  return key;
}

const b64url = (v: Buffer | string) => Buffer.from(v).toString('base64url');

async function getToken(key: ServiceAccountKey): Promise<string> {
  const tokenUri = key.token_uri ?? 'https://oauth2.googleapis.com/token';
  const now = Math.floor(Date.now() / 1000);
  const unsigned = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' })) + '.' + b64url(JSON.stringify({
    iss: key.client_email, scope: 'https://www.googleapis.com/auth/spreadsheets',
    aud: tokenUri, iat: now, exp: now + 3600,
  }));
  const sig = crypto.createSign('RSA-SHA256').update(unsigned).sign(key.private_key);
  const res = await fetch(tokenUri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: unsigned + '.' + b64url(sig),
    }),
  });
  if (!res.ok) throw new Error(`Google token request failed: ${res.status} ${await res.text()}`);
  return ((await res.json()) as { access_token: string }).access_token;
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

async function call<T>(token: string, url: string, init: RequestInit = {}): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
    });
    if (res.ok) return (await res.json()) as T;
    // Sheets API write quota is ~60/min: back off on 429 / 5xx.
    if ((res.status === 429 || res.status >= 500) && attempt < 6) { await sleep(2000 * 2 ** attempt); continue; }
    const body = await res.text();
    if (res.status === 403 || res.status === 404) {
      throw new Error(`Google Sheets ${res.status}: check GOOGLE_SHEET_ID and that the sheet is shared (Editor) with the service account email. ${body}`);
    }
    throw new Error(`Google Sheets ${res.status}: ${body}`);
  }
}

function cell(v: unknown, type: string): string | number | boolean {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v.toISOString();
  if (type === 'number') return Number(v);
  if (type === 'boolean') return Boolean(v);
  const s = String(v);
  return s.length > MAX_CELL ? s.slice(0, MAX_CELL) : s;
}

/**
 * Mirrors every dataset into its own tab (users, games, game_moves, move_dataset, data_dictionary).
 * Each run replaces the tab contents, so the sheet always equals the database at export time.
 */
export async function syncToGoogleSheets(
  pool: Pool, cfg: SheetsConfig, log: (m: string) => void = console.log,
): Promise<Record<string, number>> {
  const token = await getToken(loadKey(cfg.serviceAccount));
  const base = `${API()}/${encodeURIComponent(cfg.sheetId)}`;
  const counts: Record<string, number> = {};

  const meta = await call<{ sheets: { properties: { title: string } }[] }>(token, `${base}?fields=sheets.properties.title`);
  const existing = new Set(meta.sheets.map(s => s.properties.title));
  const tabs = ['data_dictionary', ...DATASETS.map(d => d.sheet)];
  const toAdd = tabs.filter(t => !existing.has(t));
  if (toAdd.length) {
    await call(token, `${base}:batchUpdate`, {
      method: 'POST',
      body: JSON.stringify({
        requests: toAdd.map(title => ({
          addSheet: { properties: { title, gridProperties: { rowCount: 2, columnCount: 30 } } },
        })),
      }),
    });
  }

  const q = (tab: string) => encodeURIComponent(`'${tab}'`);
  const write = async (tab: string, values: unknown[][], first: boolean) => {
    if (first) {
      await call(token, `${base}/values/${q(tab)}!A1?valueInputOption=RAW`, {
        method: 'PUT', body: JSON.stringify({ values }),
      });
    } else {
      await call(token, `${base}/values/${q(tab)}!A1:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, {
        method: 'POST', body: JSON.stringify({ values }),
      });
    }
  };

  // data dictionary
  const dict: unknown[][] = [['dataset', 'column', 'type', 'description']];
  for (const ds of DATASETS) {
    dict.push([ds.name, '(table)', '', ds.description]);
    for (const c of ds.columns) dict.push([ds.name, c.name, c.type, c.description]);
  }
  await call(token, `${base}/values/${q('data_dictionary')}:clear`, { method: 'POST', body: '{}' });
  await write('data_dictionary', dict, true);

  let cellsUsed = dict.length * 4;
  for (const ds of DATASETS) {
    await call(token, `${base}/values/${q(ds.sheet)}:clear`, { method: 'POST', body: '{}' });
    const header = ds.columns.map(c => c.name);
    await write(ds.sheet, [header], true);

    let batch: unknown[][] = [];
    let total = 0;
    const flush = async () => {
      if (!batch.length) return;
      await write(ds.sheet, batch, false);
      batch = [];
      await sleep(1100); // stay under per-minute write quota
    };
    for await (const r of rows(pool, ds.sql)) {
      if (cellsUsed + (total + 1) * header.length > MAX_CELLS) {
        log(`Google Sheets: ${ds.name} truncated at the 10M-cell spreadsheet limit`);
        break;
      }
      batch.push(ds.columns.map(c => cell(r[c.name], c.type)));
      total++;
      if (batch.length >= BATCH_ROWS) await flush();
    }
    await flush();
    cellsUsed += (total + 1) * header.length;
    counts[ds.name] = total;
  }
  return counts;
}
