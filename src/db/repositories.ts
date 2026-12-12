import type { Pool } from 'pg';

export type Color = 'w' | 'b';
export type GameResult = 'white_win' | 'black_win' | 'draw';
export type Termination =
  | 'checkmate' | 'stalemate' | 'insufficient_material'
  | 'threefold_repetition' | 'fifty_move_rule' | 'draw' | 'disconnect' | 'timeout';

export interface MoveRecord {
  gameId: string;
  ply: number;
  userId: string;
  color: Color;
  piece: string;
  from: string;
  to: string;
  promotion?: string;
  captured?: string;
  san: string;
  uci: string;
  fenBefore: string;
  fenAfter: string;
  isCapture: boolean;
  isCheck: boolean;
  isCheckmate: boolean;
  thinkTimeMs: number;
}

/** UserTable: identity lookups used when a player is slotted into a game. */
export class UserRepo {
  constructor(private pool: Pool) {}

  async upsertGuest(clientToken: string, username: string): Promise<{ id: string; username: string }> {
    const { rows } = await this.pool.query(
      `INSERT INTO users (client_token, username) VALUES ($1, $2)
       ON CONFLICT (client_token) DO UPDATE SET username = EXCLUDED.username, last_seen_at = now()
       RETURNING id, username`,
      [clientToken, username],
    );
    return rows[0];
  }
}

/** games table */
export class GameRepo {
  constructor(private pool: Pool) {}

  /** Returns null if a live game already uses this code. */
  async createWaiting(code: string, whiteUserId: string, initialFen: string): Promise<string | null> {
    const { rows } = await this.pool.query(
      `INSERT INTO games (code, white_user_id, initial_fen) VALUES ($1, $2, $3)
       ON CONFLICT DO NOTHING RETURNING id`,
      [code, whiteUserId, initialFen],
    );
    return rows[0]?.id ?? null;
  }

  async isWaiting(code: string): Promise<boolean> {
    const { rowCount } = await this.pool.query(
      `SELECT 1 FROM games WHERE code = $1 AND status = 'waiting'`, [code]);
    return (rowCount ?? 0) > 0;
  }

  async isLive(code: string): Promise<boolean> {
    const { rowCount } = await this.pool.query(
      `SELECT 1 FROM games WHERE code = $1 AND status IN ('waiting','active')`, [code]);
    return (rowCount ?? 0) > 0;
  }

  /** Fills the black slot. Returns false if the slot was already taken / game not waiting. */
  async seatBlack(gameId: string, blackUserId: string): Promise<boolean> {
    const { rowCount } = await this.pool.query(
      `UPDATE games SET black_user_id = $2, status = 'active', started_at = now()
       WHERE id = $1 AND status = 'waiting' AND black_user_id IS NULL AND white_user_id <> $2`,
      [gameId, blackUserId],
    );
    return (rowCount ?? 0) > 0;
  }

  async cancel(gameId: string): Promise<void> {
    await this.pool.query(
      `UPDATE games SET status = 'cancelled', ended_at = now() WHERE id = $1 AND status = 'waiting'`, [gameId]);
  }

  async finish(gameId: string, result: GameResult, termination: Termination,
               finalFen: string, pgn: string, moveCount: number): Promise<void> {
    await this.pool.query(
      `UPDATE games SET status = 'finished', result = $2, termination = $3,
              final_fen = $4, pgn = $5, move_count = $6, ended_at = now()
       WHERE id = $1 AND status = 'active'`,
      [gameId, result, termination, finalFen, pgn, moveCount],
    );
  }
}

/** game_moves table */
export class MoveRepo {
  constructor(private pool: Pool) {}

  async insert(m: MoveRecord): Promise<void> {
    await this.pool.query(
      `INSERT INTO game_moves
        (game_id, ply, user_id, color, piece, from_sq, to_sq, promotion, captured, san, uci,
         fen_before, fen_after, is_capture, is_check, is_checkmate, think_time_ms)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
      [m.gameId, m.ply, m.userId, m.color, m.piece, m.from, m.to, m.promotion ?? null,
       m.captured ?? null, m.san, m.uci, m.fenBefore, m.fenAfter, m.isCapture, m.isCheck,
       m.isCheckmate, m.thinkTimeMs],
    );
  }
}

/** In-memory fallback implementations when PostgreSQL is not running locally */
export class InMemoryUserRepo {
  private users = new Map<string, { id: string; username: string }>();

  async upsertGuest(clientToken: string, username: string): Promise<{ id: string; username: string }> {
    let u = this.users.get(clientToken);
    if (!u) {
      u = { id: 'usr_' + Math.random().toString(36).slice(2, 9), username: username || 'Guest' };
      this.users.set(clientToken, u);
    } else {
      u.username = username || u.username;
    }
    return { ...u };
  }
}

export class InMemoryGameRepo {
  private games = new Map<string, {
    id: string;
    code: string;
    whiteUserId: string;
    blackUserId?: string;
    status: 'waiting' | 'active' | 'finished' | 'cancelled';
    initialFen: string;
    result?: GameResult;
    termination?: Termination;
    finalFen?: string;
    pgn?: string;
    moveCount?: number;
  }>();

  async createWaiting(code: string, whiteUserId: string, initialFen: string): Promise<string | null> {
    const isLive = [...this.games.values()].some(g => g.code === code && (g.status === 'waiting' || g.status === 'active'));
    if (isLive) return null;
    const id = 'game_' + Math.random().toString(36).slice(2, 9);
    this.games.set(id, { id, code, whiteUserId, status: 'waiting', initialFen });
    return id;
  }

  async isWaiting(code: string): Promise<boolean> {
    return [...this.games.values()].some(g => g.code === code && g.status === 'waiting');
  }

  async isLive(code: string): Promise<boolean> {
    return [...this.games.values()].some(g => g.code === code && (g.status === 'waiting' || g.status === 'active'));
  }

  async seatBlack(gameId: string, blackUserId: string): Promise<boolean> {
    const g = this.games.get(gameId);
    if (!g || g.status !== 'waiting' || g.blackUserId || g.whiteUserId === blackUserId) return false;
    g.blackUserId = blackUserId;
    g.status = 'active';
    return true;
  }

  async cancel(gameId: string): Promise<void> {
    const g = this.games.get(gameId);
    if (g && g.status === 'waiting') g.status = 'cancelled';
  }

  async finish(gameId: string, result: GameResult, termination: Termination,
               finalFen: string, pgn: string, moveCount: number): Promise<void> {
    const g = this.games.get(gameId);
    if (g) {
      g.status = 'finished';
      g.result = result;
      g.termination = termination;
      g.finalFen = finalFen;
      g.pgn = pgn;
      g.moveCount = moveCount;
    }
  }
}

export class InMemoryMoveRepo {
  private moves: MoveRecord[] = [];

  async insert(m: MoveRecord): Promise<void> {
    this.moves.push(m);
  }
}

