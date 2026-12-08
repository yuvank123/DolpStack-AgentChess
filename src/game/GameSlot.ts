import { Chess } from 'chess.js';
import type { Socket } from 'socket.io';
import type {
  GameRepo, MoveRepo, UserRepo,
  InMemoryGameRepo, InMemoryMoveRepo, InMemoryUserRepo,
  Color, GameResult, Termination
} from '../db/repositories';

export interface PlayerSeat {
  userId: string;
  token: string;
  username: string;
  socketId: string;
  connected: boolean;
  disconnectTimer?: ReturnType<typeof setTimeout>;
}

export interface MoveInput { from: string; to: string; promotion?: string }

export interface GameOverInfo {
  result: GameResult;
  termination: Termination;
}

export interface GameSyncState {
  gameId: string;
  code: string;
  color: Color;
  role: 'created' | 'joined' | 'reconnected';
  started: boolean;
  fen: string;
  moves: MoveInput[];
  whiteUsername: string;
  blackUsername?: string;
  whiteConnected: boolean;
  blackConnected: boolean;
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

interface EndedSlotMeta {
  gameId: string;
  whiteToken: string;
  blackToken?: string;
}

export type JoinOutcome =
  | { ok: true; role: 'created' | 'joined' | 'reconnected'; started: boolean; color: Color; state: GameSyncState }
  | { ok: false; error: 'codeInUse' | 'invalidCode' | 'invalidUser' | 'roomExpired' };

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
  private static readonly RECONNECT_GRACE_MS = 15_000;
  private static readonly MAX_RECENT_ENDED = 500;
  private static readonly MAX_ENDED_GAME_IDS = 2000;

  private slots = new Map<string, Slot>();
  private bySocket = new Map<string, string>(); // socketId -> code
  private recentlyEnded = new Map<string, EndedSlotMeta>();
  private endedGameIds = new Set<string>();
  private onDisconnectTimeout?: (code: string, over?: GameOverInfo) => void;

  constructor(
    private users: UserRepo | InMemoryUserRepo,
    private games: GameRepo | InMemoryGameRepo,
    private moves: MoveRepo | InMemoryMoveRepo,
    private log: (msg: string, err?: unknown) => void = console.error,
    private onGameEnded?: () => void,
  ) {}

  setDisconnectTimeoutHandler(handler: (code: string, over?: GameOverInfo) => void): void {
    this.onDisconnectTimeout = handler;
  }

  /** Seat a player or reconnect an existing seat when returning/refreshing with matching token. */
  async join(
    socket: Socket,
    data: { code: string; color: Color; token: string; username: string; gameId?: string },
  ): Promise<JoinOutcome> {
    const code = String(data.code ?? '').trim().slice(0, 64);
    if (!code) return { ok: false, error: 'invalidCode' };
    if (!data.token || typeof data.token !== 'string' || data.token.length > 128) {
      return { ok: false, error: 'invalidUser' };
    }
    const expectedGameId = typeof data.gameId === 'string' && data.gameId.trim() ? data.gameId.trim() : undefined;
    const username = (String(data.username ?? '').trim() || 'Guest').slice(0, 32);
    const user = await this.users.upsertGuest(data.token, username);
    const existingSlot = this.slots.get(code);

    // 1. If a client expects a specific gameId that is already ended, gone, or mismatched, reject permanently.
    if (
      expectedGameId &&
      (this.endedGameIds.has(expectedGameId) || !existingSlot || existingSlot.ended || existingSlot.gameId !== expectedGameId)
    ) {
      return { ok: false, error: 'roomExpired' };
    }

    // 2. Never allow joining, reconnecting to, or overwriting a slot whose match has already ended.
    if (existingSlot && existingSlot.ended) {
      const isParticipant = existingSlot.white.token === data.token || existingSlot.black?.token === data.token;
      if (isParticipant) return { ok: false, error: 'roomExpired' };
      return { ok: false, error: data.color === 'w' ? 'codeInUse' : 'invalidCode' };
    }

    if (existingSlot && !existingSlot.ended) {
      if (data.color === 'w') {
        if (existingSlot.white.token === data.token) {
          return this.reconnectSeat(socket, existingSlot, 'w', user.username);
        }
        return { ok: false, error: 'codeInUse' };
      }

      if (existingSlot.black) {
        if (existingSlot.black.token === data.token) {
          return this.reconnectSeat(socket, existingSlot, 'b', user.username);
        }
        return { ok: false, error: 'invalidCode' };
      }

      if (existingSlot.white.userId === user.id || existingSlot.white.token === data.token) {
        return { ok: false, error: 'invalidCode' }; // can't play yourself
      }

      const blackSeat: PlayerSeat = {
        userId: user.id,
        token: data.token,
        username: user.username,
        socketId: socket.id,
        connected: true,
      };
      // Reserve synchronously so two joiners can't both take the seat.
      existingSlot.black = blackSeat;
      const seated = await this.games.seatBlack(existingSlot.gameId, user.id);
      if (!seated) {
        existingSlot.black = undefined;
        return { ok: false, error: 'invalidCode' };
      }
      existingSlot.lastMoveAt = Date.now();
      this.recentlyEnded.delete(code);
      this.bySocket.set(socket.id, code);
      await socket.join(code);
      return {
        ok: true,
        role: 'joined',
        started: true,
        color: 'b',
        state: this.buildSyncState(existingSlot, 'b', 'joined'),
      };
    }

    // 3. Block participants of a recently ended match from reviving the same room code/token
    // via Chrome Back/Forward, bookmark/URL reopen, or stale session state.
    const endedMeta = this.recentlyEnded.get(code);
    if (endedMeta && (endedMeta.whiteToken === data.token || endedMeta.blackToken === data.token)) {
      return { ok: false, error: 'roomExpired' };
    }

    if (data.color === 'b') {
      return { ok: false, error: endedMeta ? 'roomExpired' : 'invalidCode' };
    }

    const chess = new Chess();
    const gameId = await this.games.createWaiting(code, user.id, chess.fen());
    if (!gameId) return { ok: false, error: 'codeInUse' };
    const slot: Slot = {
      code,
      gameId,
      chess,
      white: {
        userId: user.id,
        token: data.token,
        username: user.username,
        socketId: socket.id,
        connected: true,
      },
      lastMoveAt: Date.now(),
      ended: false,
      writeQueue: Promise.resolve(),
    };
    this.recentlyEnded.delete(code);
    this.slots.set(code, slot);
    this.bySocket.set(socket.id, code);
    await socket.join(code);
    return {
      ok: true,
      role: 'created',
      started: false,
      color: 'w',
      state: this.buildSyncState(slot, 'w', 'created'),
    };
  }

  /** True if a game with this code is waiting for a second player (used by the /black route). */
  hasOpenSlot(code: string): boolean {
    const s = this.slots.get(code);
    return !!s && !s.black && !s.ended;
  }

  /** True if a live (waiting or active) in-memory slot exists for this code. */
  hasActiveOrWaitingSlot(code: string): boolean {
    const s = this.slots.get(code);
    return !!s && !s.ended;
  }

  /** True if the requester owns the live White seat and may reload /white?code=... directly. */
  canAccessWhite(code: string, token?: string): boolean {
    const s = this.slots.get(code);
    return !!s && !s.ended && !!token && s.white.token === token;
  }

  /**
   * True if /black?code=... should render: open waiting slot, reconnecting Black player,
   * or a participant reloading a recently ended/expired match (so client can show notice).
   */
  canAccessBlack(code: string, token?: string): boolean {
    const s = this.slots.get(code);
    if (s && !s.ended) {
      if (!s.black) return true;
      return !!token && s.black.token === token;
    }
    const ended = this.recentlyEnded.get(code);
    if (ended && token && (ended.blackToken === token || ended.whiteToken === token)) {
      return true;
    }
    return false;
  }

  applyMove(socketId: string, input: MoveInput): MoveOutcome {
    const code = this.bySocket.get(socketId);
    const slot = code ? this.slots.get(code) : undefined;
    if (!slot) return { ok: false, reason: 'noGame' };
    if (!slot.black) return { ok: false, reason: 'notStarted', fen: slot.chess.fen() };
    if (slot.ended) return { ok: false, reason: 'gameOver', fen: slot.chess.fen() };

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
    if (over) {
      this.finish(slot, over);
      this.recordRecentlyEnded(slot);
    }
    return { ok: true, move: { from: m.from, to: m.to, promotion: m.promotion }, over };
  }

  /**
   * Temporary socket drop (e.g. browser refresh or brief disconnect). Keeps the slot
   * alive for RECONNECT_GRACE_MS so the player can rejoin without losing the match.
   */
  handleDisconnect(socketId: string): { code: string; reconnecting: boolean; over?: GameOverInfo } | null {
    const code = this.bySocket.get(socketId);
    this.bySocket.delete(socketId);
    const slot = code ? this.slots.get(code) : undefined;
    if (!code || !slot) return null;

    const seatColor: Color | null =
      slot.white.socketId === socketId ? 'w' : slot.black?.socketId === socketId ? 'b' : null;
    // Ignore stale disconnects if the player already reconnected on a newer socket.
    if (!seatColor) return null;

    const seat = seatColor === 'w' ? slot.white : slot.black!;
    seat.connected = false;
    if (seat.disconnectTimer) {
      clearTimeout(seat.disconnectTimer);
      seat.disconnectTimer = undefined;
    }

    if (slot.ended) {
      this.cleanupSlotIfBothGone(slot);
      return { code, reconnecting: false };
    }

    seat.disconnectTimer = setTimeout(() => {
      seat.disconnectTimer = undefined;
      const current = this.slots.get(code);
      if (!current || current !== slot || current.ended || seat.connected) return;
      const over = this.abortDisconnectedMatch(current, seatColor);
      this.onDisconnectTimeout?.(code, over);
    }, GameSlotManager.RECONNECT_GRACE_MS);
    seat.disconnectTimer.unref?.();

    return { code, reconnecting: true };
  }

  /** Deliberate exit (e.g. clicking Lobby): ends/cancels the match immediately. */
  handleLeave(socketId: string): { code: string; over?: GameOverInfo } | null {
    const code = this.bySocket.get(socketId);
    this.bySocket.delete(socketId);
    const slot = code ? this.slots.get(code) : undefined;
    if (!code || !slot) return null;

    const seatColor: Color | null =
      slot.white.socketId === socketId ? 'w' : slot.black?.socketId === socketId ? 'b' : null;
    if (!seatColor) return null;

    const seat = seatColor === 'w' ? slot.white : slot.black!;
    seat.connected = false;
    if (seat.disconnectTimer) {
      clearTimeout(seat.disconnectTimer);
      seat.disconnectTimer = undefined;
    }

    if (slot.ended) {
      this.cleanupSlotIfBothGone(slot);
      return { code };
    }

    const over = this.abortDisconnectedMatch(slot, seatColor);
    return { code, over };
  }

  private async reconnectSeat(
    socket: Socket,
    slot: Slot,
    color: Color,
    username: string,
  ): Promise<JoinOutcome> {
    const seat = color === 'w' ? slot.white : slot.black!;
    if (seat.disconnectTimer) {
      clearTimeout(seat.disconnectTimer);
      seat.disconnectTimer = undefined;
    }
    if (seat.socketId && seat.socketId !== socket.id) {
      this.bySocket.delete(seat.socketId);
    }
    seat.socketId = socket.id;
    seat.connected = true;
    seat.username = username;
    this.bySocket.set(socket.id, slot.code);
    await socket.join(slot.code);
    return {
      ok: true,
      role: 'reconnected',
      started: !!slot.black,
      color,
      state: this.buildSyncState(slot, color, 'reconnected'),
    };
  }

  private buildSyncState(slot: Slot, color: Color, role: 'created' | 'joined' | 'reconnected'): GameSyncState {
    const moves: MoveInput[] = slot.chess.history({ verbose: true }).map(m => ({
      from: m.from,
      to: m.to,
      promotion: m.promotion,
    }));
    return {
      gameId: slot.gameId,
      code: slot.code,
      color,
      role,
      started: !!slot.black,
      fen: slot.chess.fen(),
      moves,
      whiteUsername: slot.white.username,
      blackUsername: slot.black?.username,
      whiteConnected: slot.white.connected,
      blackConnected: slot.black?.connected ?? false,
    };
  }

  private abortDisconnectedMatch(slot: Slot, leftColor: Color): GameOverInfo | undefined {
    this.clearSeatTimers(slot);
    let over: GameOverInfo | undefined;
    if (!slot.black) {
      slot.ended = true;
      this.recordRecentlyEnded(slot);
      this.enqueue(slot, async () => {
        await this.games.cancel(slot.gameId);
        this.notifyEnded();
      });
    } else {
      over = { result: leftColor === 'w' ? 'black_win' : 'white_win', termination: 'disconnect' };
      this.finish(slot, over);
      this.recordRecentlyEnded(slot);
    }
    this.cleanupSlotIfBothGone(slot);
    return over;
  }

  private cleanupSlotIfBothGone(slot: Slot): void {
    const anyConnected = slot.white.connected || Boolean(slot.black?.connected);
    if (!anyConnected) {
      this.clearSeatTimers(slot);
      this.slots.delete(slot.code);
    }
  }

  private clearSeatTimers(slot: Slot): void {
    if (slot.white.disconnectTimer) {
      clearTimeout(slot.white.disconnectTimer);
      slot.white.disconnectTimer = undefined;
    }
    if (slot.black?.disconnectTimer) {
      clearTimeout(slot.black.disconnectTimer);
      slot.black.disconnectTimer = undefined;
    }
  }

  private recordRecentlyEnded(slot: Slot): void {
    this.endedGameIds.add(slot.gameId);
    if (this.endedGameIds.size > GameSlotManager.MAX_ENDED_GAME_IDS) {
      const oldestGameId = this.endedGameIds.values().next().value;
      if (oldestGameId !== undefined) this.endedGameIds.delete(oldestGameId);
    }
    this.recentlyEnded.delete(slot.code);
    this.recentlyEnded.set(slot.code, {
      gameId: slot.gameId,
      whiteToken: slot.white.token,
      blackToken: slot.black?.token,
    });
    if (this.recentlyEnded.size > GameSlotManager.MAX_RECENT_ENDED) {
      const oldest = this.recentlyEnded.keys().next().value;
      if (oldest !== undefined) this.recentlyEnded.delete(oldest);
    }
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