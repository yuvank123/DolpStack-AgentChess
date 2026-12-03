import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { io as connect, type Socket } from 'socket.io-client';
import type { AddressInfo } from 'net';
import fs from 'fs';
import os from 'os';
import path from 'path';
import ExcelJS from 'exceljs';
import { Pool } from 'pg';
import { migrate } from '../src/db/migrate';
import { createServer } from '../src/server';
import { writeExportFiles } from '../src/export/files';

const DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://chess:chess@localhost:5432/chess_test';

let pool: Pool, server: ReturnType<typeof createServer>, url: string;
const sockets: Socket[] = [];

const client = () => {
  const s = connect(url, { transports: ['websocket'], forceNew: true });
  sockets.push(s);
  return s;
};
const once = <T = any>(s: Socket, ev: string) => new Promise<T>(res => s.once(ev, res));
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

async function startGame(code: string) {
  const w = client(), b = client();
  w.emit('joinGame', { code, color: 'w', token: 'tok-' + code + '-w', username: 'Alice' });
  await sleep(150);
  const started = Promise.all([once(w, 'startGame'), once(b, 'startGame')]);
  b.emit('joinGame', { code, color: 'b', token: 'tok-' + code + '-b', username: 'Bob' });
  await started;
  return { w, b };
}

beforeAll(async () => {
  pool = new Pool({ connectionString: DATABASE_URL });
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate(pool);
  server = createServer(pool);
  await new Promise<void>(r => server.server.listen(0, r));
  url = `http://localhost:${(server.server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  sockets.forEach(s => s.close());
  await sleep(300);
  await server.slots.drain();
  server.io.close();
  await pool.end();
});

describe('full game flow', () => {
  it("persists users, games and game_moves for a fool's mate, and exports them", async () => {
    const { w, b } = await startGame('mate');
    const over = Promise.all([once(w, 'gameOver'), once(b, 'gameOver')]);

    const play = async (from: Socket, to: Socket, m: any) => {
      const got = once(to, 'newMove');
      from.emit('move', m);
      expect(await got).toMatchObject({ from: m.from, to: m.to });
    };
    await play(w, b, { from: 'f2', to: 'f3' });
    await play(b, w, { from: 'e7', to: 'e5' });
    await play(w, b, { from: 'g2', to: 'g4' });
    b.emit('move', { from: 'd8', to: 'h4' });
    const [ow] = await over;
    expect(ow).toEqual({ result: 'black_win', termination: 'checkmate' });
    await server.slots.drain();

    const users = (await pool.query('SELECT username FROM users ORDER BY username')).rows;
    expect(users.map(u => u.username)).toEqual(['Alice', 'Bob']);

    const g = (await pool.query('SELECT * FROM games WHERE code = $1', ['mate'])).rows[0];
    expect(g).toMatchObject({ status: 'finished', result: 'black_win', termination: 'checkmate', move_count: 4 });
    expect(g.white_user_id).not.toEqual(g.black_user_id);
    expect(g.pgn).toContain('Qh4#');

    const moves = (await pool.query('SELECT * FROM game_moves WHERE game_id = $1 ORDER BY ply', [g.id])).rows;
    expect(moves.map(m => m.san)).toEqual(['f3', 'e5', 'g4', 'Qh4#']);
    expect(moves.map(m => m.color)).toEqual(['w', 'b', 'w', 'b']);
    expect(moves.map(m => m.user_id)).toEqual([g.white_user_id, g.black_user_id, g.white_user_id, g.black_user_id]);
    expect(moves[3]).toMatchObject({ is_checkmate: true, is_check: true, uci: 'd8h4', piece: 'q' });
    expect(moves[1].fen_before).toBe(moves[0].fen_after);

    const ds = (await pool.query('SELECT ply, mover_outcome FROM v_move_dataset WHERE game_id = $1 ORDER BY ply', [g.id])).rows;
    expect(ds.map(r => Number(r.mover_outcome))).toEqual([0, 1, 0, 1]);

    // ---- export ----
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chess-export-'));
    const res = await writeExportFiles(pool, dir);
    expect(res.rowCounts).toMatchObject({ users: 2, games: 1, game_moves: 4, move_dataset: 4 });

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(res.xlsx);
    expect(wb.worksheets.map(s => s.name)).toEqual(['data_dictionary', 'users', 'games', 'game_moves', 'move_dataset']);
    expect(wb.getWorksheet('game_moves')!.rowCount).toBe(5); // header + 4
    expect(wb.getWorksheet('users')!.getRow(1).values).not.toContain('client_token');

    const csv = fs.readFileSync(path.join(dir, 'game_moves.csv'), 'utf8').trim().split('\n');
    expect(csv).toHaveLength(5);
    expect(csv[0]).toContain('fen_before');
    expect(fs.readFileSync(path.join(dir, 'users.csv'), 'utf8')).not.toContain('tok-');
  });

  it('rejects illegal and out-of-turn moves and stores nothing for them', async () => {
    const { w, b } = await startGame('guard');
    const rej1 = once(b, 'moveRejected');
    b.emit('move', { from: 'e7', to: 'e5' });       // black moving first
    expect((await rej1).fen).toContain('rnbqkbnr/pppppppp');
    const rej2 = once(w, 'moveRejected');
    w.emit('move', { from: 'e2', to: 'e5' });       // illegal pawn jump
    await rej2;
    await server.slots.drain();
    const n = (await pool.query(
      `SELECT count(*)::int n FROM game_moves m JOIN games g ON g.id = m.game_id WHERE g.code = 'guard'`)).rows[0].n;
    expect(n).toBe(0);
    w.close(); b.close();
  });

  it('records a disconnect as a win for the remaining player', async () => {
    const { w, b } = await startGame('drop');
    w.emit('move', { from: 'e2', to: 'e4' });
    await once(b, 'newMove');
    const over = once(b, 'gameOver');
    w.close();
    expect(await over).toEqual({ result: 'black_win', termination: 'disconnect' });
    await sleep(100);
    await server.slots.drain();
    const g = (await pool.query(`SELECT status, result, termination, move_count FROM games WHERE code='drop'`)).rows[0];
    expect(g).toMatchObject({ status: 'finished', result: 'black_win', termination: 'disconnect' });
    b.close();
  });

  it('enforces invite-code rules and cancels abandoned waiting games', async () => {
    const w = client();
    w.emit('joinGame', { code: 'dup', color: 'w', token: 'tok-dup-1', username: 'A' });
    await sleep(150);

    const w2 = client();
    const err = once(w2, 'joinError');
    w2.emit('joinGame', { code: 'dup', color: 'w', token: 'tok-dup-2', username: 'B' });
    expect(await err).toBe('codeInUse');

    const bad = client();
    const err2 = once(bad, 'joinError');
    bad.emit('joinGame', { code: 'nope', color: 'b', token: 'tok-x', username: 'X' });
    expect(await err2).toBe('invalidCode');

    w.close();
    await sleep(200);
    await server.slots.drain();
    const g = (await pool.query(`SELECT status FROM games WHERE code='dup'`)).rows[0];
    expect(g.status).toBe('cancelled');

    // code is reusable afterwards
    const w3 = client();
    w3.emit('joinGame', { code: 'dup', color: 'w', token: 'tok-dup-3', username: 'C' });
    await sleep(200);
    const live = (await pool.query(`SELECT count(*)::int n FROM games WHERE code='dup' AND status='waiting'`)).rows[0].n;
    expect(live).toBe(1);
  });

  it('serves pages', async () => {
    const home = await fetch(url + '/');
    expect(home.status).toBe(200);
    expect(await home.text()).toContain('usernameInput');
    const black = await fetch(url + '/black?code=zzz', { redirect: 'manual' });
    expect(black.status).toBe(302);
    expect(black.headers.get('location')).toBe('/?error=invalidCode');
    const js = await fetch(url + '/public/js/app/game.js');
    expect(js.status).toBe(200);
  });
});
