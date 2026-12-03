import { Chess } from 'chess.js';
import type { Socket } from 'socket.io';
import type {
  GameRepo, MoveRepo, UserRepo,
  InMemoryGameRepo, InMemoryMoveRepo, InMemoryUserRepo,
  Color, GameResult, Termination
} from '../db/repositories';

export interface PlayerSeat {
  userId: string;
  username: string;
  socketId: string;
}

export interface MoveInput { from: string; to: string; promotion?: string }

export interface GameOverInfo {
  result: GameResult;
  termination: Termination;
}

interface Slot {
  code: string;
  gameId: string;
  chess: Chess;
  white: PlayerSeat;
  black?: PlayerSeat;
  lastMoveAt: number;
  ended: boolean;
  /** Serialises DB writes so plies are always inserted in order. */
  writeQueue: Promise<void>;
}

export type JoinOutcome =
  | { ok: true; role: 'created' | 'joined'; started: boolean; color: Color }
  | { ok: false; error: 'codeInUse' | 'invalidCode' | 'invalidUser' };

export type MoveOutcome =
  | { ok: true; move: MoveInput; over?: GameOverInfo }
  | { ok: false; reason: 'noGame' | 'notStarted' | 'gameOver' | 'notYourTurn' | 'illegal'; fen?: string };

/**
 * GameSlot (see architecture diagram): owns the two-player slot for each invite code.
 *  - UserTable  -> gives user info used when seating players
 *  - GameSlot   -> assigns the white / black slot, validates moves, tracks live state
 *  - games / game_moves -> every seat change, move and result is persisted
 *
 * onGameEnded is called AFTER a game's final state has been written to the database
 * (finished or cancelled). It is used to trigger the automatic Google Sheet export.
 */
export class GameSlotManager {
  private slots = new Map<string, Slot>();
  private bySocket = new Map<string, string>(); // socketId -> code

  constructor(
    private users: UserRepo | InMemoryUserRepo,
    private games: GameRepo | InMemoryGameRepo,
    private moves: MoveRepo | InMemoryMoveRepo,
    private log: (msg: string, err?: unknown) => void = console.error,
    private onGameEnded?: () => void,
  ) {}

  /** Seat a player. White creates the slot, black fills it. */
  async join(socket: Socket, data: { code: string; color: Color; token: string; username: string }): Promise<JoinOutcome> {
    const code = String(data.code ?? '').trim().slice(0, 64);
    if (!code) return { ok: false, error: 'invalidCode' };
    if (!data.token || typeof data.token !== 'string' || data.token.length > 128) {
      return { ok: false, error: 'invalidUser' };
    }
    const username = (String(data.username ?? '').trim() || 'Guest').slice(0, 32);
    const user = await this.users.upsertGuest(data.token, username);
    const seat: PlayerSeat = { userId: user.id, username: user.username, socketId: socket.id };

    if (data.color === 'w') {
      const chess = new Chess();
      const gameId = await this.games.createWaiting(code, user.id, chess.fen());
      if (!gameId) return { ok: false, error: 'codeInUse' };
      this.slots.set(code, {
        code, gameId, chess, white: seat, lastMoveAt: Date.now(), ended: false, writeQueue: Promise.resolve(),
      });
      this.bySocket.set(socket.id, code);
      await socket.join(code);
      return { ok: true, role: 'created', started: false, color: 'w' };
    }

    const slot = this.slots.get(code);
    if (!slot || slot.black || slot.ended) return { ok: false, error: 'invalidCode' };
    if (slot.white.userId === user.id) return { ok: false, error: 'invalidCode' }; // can't play yourself
    // Reserve synchronously so two joiners can't both take the seat.
    slot.black = seat;
    const seated = await this.games.seatBlack(slot.gameId, user.id);
    if (!seated) { slot.black = undefined; return { ok: false, error: 'invalidCode' }; }
    slot.lastMoveAt = Date.now();
    this.bySocket.set(socket.id, code);
    await socket.join(code);
    return { ok: true, role: 'joined', started: true, color: 'b' };
  }

  /** True if a game with this code is waiting for a second player (used by the /black route). */
  hasOpenSlot(code: string): boolean {
    const s = this.slots.get(code);
    return !!s && !s.black && !s.ended;
  }

  applyMove(socketId: string, input: MoveInput): MoveOutcome {
    const code = this.bySocket.get(socketId);
    const slot = code ? this.slots.get(code) : undefined;
    if (!slot) return { ok: false, reason: 'noGame' };
    if (!slot.black) return { ok: false, reason: 'notStarted' };
    if (slot.ended) return { ok: false, reason: 'gameOver' };

    const color: Color = slot.chess.turn();
    const seat = color === 'w' ? slot.white : slot.black;
    if (seat.socketId !== socketId) return { ok: false, reason: 'notYourTurn', fen: slot.chess.fen() };

    const fenBefore = slot.chess.fen();
    let m;
    try {
      m = slot.chess.move({ from: input?.from, to: input?.to, promotion: input?.promotion ?? 'q' });
    } catch {
      return { ok: false, reason: 'illegal', fen: fenBefore };
    }

    const now = Date.now();
    const thinkTimeMs = Math.max(0, now - slot.lastMoveAt);
    slot.lastMoveAt = now;
    const ply = slot.chess.history().length;
    const gameId = slot.gameId;

    this.enqueue(slot, () => this.moves.insert({
      gameId, ply, userId: seat.userId, color, piece: m.piece, from: m.from, to: m.to,
      promotion: m.promotion, captured: m.captured, san: m.san,
      uci: m.from + m.to + (m.promotion ?? ''),
      fenBefore, fenAfter: m.after,
      isCapture: m.isCapture(), isCheck: slot.chess.inCheck(), isCheckmate: slot.chess.isCheckmate(),
      thinkTimeMs,
    }));

    const over = this.detectGameOver(slot.chess);
    if (over) this.finish(slot, over);
    return { ok: true, move: { from: m.from, to: m.to, promotion: m.promotion }, over };
  }

  /** A socket dropped. Ends the game (same behaviour as the original app). */
  handleDisconnect(socketId: string): { code: string; over?: GameOverInfo } | null {
    const code = this.bySocket.get(socketId);
    this.bySocket.delete(socketId);
    const slot = code ? this.slots.get(code) : undefined;
    if (!code || !slot) return null;

    let over: GameOverInfo | undefined;
    if (!slot.ended) {
      if (!slot.black) {
        slot.ended = true;
        this.enqueue(slot, async () => {
          await this.games.cancel(slot.gameId);
          this.notifyEnded();
        });
      } else {
        const leftWhite = slot.white.socketId === socketId;
        over = { result: leftWhite ? 'black_win' : 'white_win', termination: 'disconnect' };
        this.finish(slot, over);
      }
    }
    // Free the code once both sockets are gone.
    const white = slot.white.socketId, black = slot.black?.socketId;
    const stillConnected = [white, black].some(id => id && id !== socketId && this.bySocket.has(id));
    if (!stillConnected) this.slots.delete(code);
    return { code, over };
  }

  /** Wait for in-flight DB writes (graceful shutdown / tests). */
  async drain(): Promise<void> {
    await Promise.all([...this.slots.values()].map(s => s.writeQueue));
  }

  private finish(slot: Slot, over: GameOverInfo) {
    slot.ended = true;
    const fen = slot.chess.fen();
    const pgn = slot.chess.pgn();
    const count = slot.chess.history().length;
    // Runs inside the write queue, so it fires only after every move and the result are saved.
    this.enqueue(slot, async () => {
      await this.games.finish(slot.gameId, over.result, over.termination, fen, pgn, count);
      this.notifyEnded();
    });
  }

  private notifyEnded() {
    try { this.onGameEnded?.(); }
    catch (e) { this.log('onGameEnded callback failed', e); }
  }

  private enqueue(slot: Slot, job: () => Promise<void>) {
    slot.writeQueue = slot.writeQueue.then(job).catch(e => this.log(`DB write failed for game ${slot.gameId}`, e));
  }

  private detectGameOver(chess: Chess): GameOverInfo | undefined {
    if (!chess.isGameOver()) return undefined;
    if (chess.isCheckmate()) {
      return { result: chess.turn() === 'w' ? 'black_win' : 'white_win', termination: 'checkmate' };
    }
    let termination: Termination = 'draw';
    if (chess.isStalemate()) termination = 'stalemate';
    else if (chess.isInsufficientMaterial()) termination = 'insufficient_material';
    else if (chess.isThreefoldRepetition()) termination = 'threefold_repetition';
    else if (chess.isDrawByFiftyMoves()) termination = 'fifty_move_rule';
    return { result: 'draw', termination };
  }
}