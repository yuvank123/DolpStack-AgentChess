import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import http from 'http';
import crypto from 'crypto';
import type { AddressInfo } from 'net';
import { Pool } from 'pg';
import { migrate } from '../src/db/migrate';
import { syncToGoogleSheets } from '../src/export/sheets';

const DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://chess:chess@localhost:5432/chess_test';
let pool: Pool, mock: http.Server, calls: { method: string; url: string; auth?: string; body: any }[] = [];
let base: string;

beforeAll(async () => {
  pool = new Pool({ connectionString: DATABASE_URL });
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate(pool);
  const u = (await pool.query(`INSERT INTO users (client_token, username) VALUES ('t1','Alice'),('t2','Bob') RETURNING id`)).rows;
  const g = (await pool.query(
    `INSERT INTO games (code, white_user_id, black_user_id, status, result, termination, initial_fen, move_count)
     VALUES ('c',$1,$2,'finished','white_win','checkmate','startpos',1) RETURNING id`, [u[0].id, u[1].id])).rows[0];
  await pool.query(
    `INSERT INTO game_moves (game_id, ply, user_id, color, piece, from_sq, to_sq, san, uci, fen_before, fen_after,
       is_capture, is_check, is_checkmate, think_time_ms) VALUES ($1,1,$2,'w','p','e2','e4','e4','e2e4','a','b',false,false,false,5)`,
    [g.id, u[0].id]);

  mock = http.createServer((req, res) => {
    let data = '';
    req.on('data', c => (data += c));
    req.on('end', () => {
      const url = req.url ?? '';
      if (url === '/token') {
        res.setHeader('content-type', 'application/json');
        return void res.end(JSON.stringify({ access_token: 'tok123' }));
      }
      calls.push({ method: req.method!, url, auth: req.headers.authorization, body: data ? JSON.parse(data) : undefined });
      res.setHeader('content-type', 'application/json');
      if (req.method === 'GET') return void res.end(JSON.stringify({ sheets: [{ properties: { title: 'Sheet1' } }] }));
      res.end('{}');
    });
  });
  await new Promise<void>(r => mock.listen(0, r));
  base = `http://localhost:${(mock.address() as AddressInfo).port}`;
  process.env.GOOGLE_SHEETS_API_BASE = base + '/v4/spreadsheets';
});

afterAll(async () => { mock.close(); await pool.end(); });

describe('Google Sheets sync (against a mock Sheets API)', () => {
  it('creates tabs, clears them, and writes header + rows with proper types', async () => {
    const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    const key = JSON.stringify({
      client_email: 'svc@proj.iam.gserviceaccount.com',
      private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
      token_uri: base + '/token',
    });
    calls = [];
    const counts = await syncToGoogleSheets(pool, { serviceAccount: key, sheetId: 'SHEET123' }, () => {});
    expect(counts).toEqual({ users: 2, games: 1, game_moves: 1, move_dataset: 1 });
    expect(calls.every(c => c.auth === 'Bearer tok123')).toBe(true);

    const add = calls.find(c => c.url.endsWith(':batchUpdate'))!;
    expect(add.body.requests.map((r: any) => r.addSheet.properties.title))
      .toEqual(['data_dictionary', 'users', 'games', 'game_moves', 'move_dataset']);

    const clears = calls.filter(c => c.url.includes(':clear')).length;
    expect(clears).toBe(5);

    const gm = calls.filter(c => c.url.includes('game_moves')).filter(c => c.method !== 'POST' || c.url.includes('append'));
    const header = gm.find(c => c.method === 'PUT')!.body.values[0];
    expect(header).toContain('fen_before');
    const row = gm.find(c => c.url.includes('append'))!.body.values[0];
    expect(row[header.indexOf('ply')]).toBe(1);
    expect(row[header.indexOf('is_capture')]).toBe(false);
    expect(row[header.indexOf('san')]).toBe('e4');
    expect(row[header.indexOf('promotion')]).toBe('');

    const usersWrite = JSON.stringify(calls.filter(c => c.url.includes('/values/%27users%27')).map(c => c.body));
    expect(usersWrite).not.toContain('t1'); // client_token never leaves the DB
  });
});
