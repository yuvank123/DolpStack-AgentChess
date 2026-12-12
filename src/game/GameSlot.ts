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

export type TimeControlId = 'rapid_10' | 'rapid_15' | 'blitz_5';

export interface TimeControlConfig {
  id: TimeControlId;
  mode: 'Rapid' | 'Blitz';
  label: string;
  initialMs: number;
  incrementMs: number;
}

export const TIME_CONTROLS: Record<TimeControlId, TimeControlConfig> = {
  rapid_10: { id: 'rapid_10', mode: 'Rapid', label: '10 min', initialMs: 10 * 60_000, incrementMs: 0 },
  rapid_15: { id: 'rapid_15', mode: 'Rapid', label: '15 min', initialMs: 15 * 60_000, incrementMs: 0 },
  blitz_5: { id: 'blitz_5', mode: 'Blitz', label: '5 min', initialMs: 5 * 60_000, incrementMs: 0 },
};

/** Normalizes user-supplied or missing time control values to Rapid 10|0. */
export function normalizeTimeControl(input: unknown): TimeControlConfig {
  if (typeof input === 'string' && input in TIME_CONTROLS) {
    return TIME_CONTROLS[input as TimeControlId];
  }
  return TIME_CONTROLS.rapid_10;
}

export interface ClockSnapshot {
  timeControl: TimeControlConfig;
  whiteRemainingMs: number;
  blackRemainingMs: number;
  activeColor: Color | null;
  running: boolean;
  serverNowMs: number;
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
  clock: ClockSnapshot;
}

interface Slot {
  code: string;
  gameId: string;
  chess: Chess;
  white: PlayerSeat;
  black?: PlayerSeat;
  timeControl: TimeControlConfig;
  whiteRemainingMs: number;
  blackRemainingMs: number;
  activeClockColor: Color | null;
  clockLastStartedAt: number | null;
  timeoutTimer?: ReturnType<typeof setTimeout>;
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
  | { ok: true; move: MoveInput; over?: GameOverInfo; clock: ClockSnapshot }
  | { ok: false; reason: 'noGame' | 'notStarted' | 'gameOver' | 'notYourTurn' | 'illegal'; fen?: string; over?: GameOverInfo; clock?: ClockSnapshot };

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
  private onClockTimeout?: (code: string, payload: { over: GameOverInfo; clock: ClockSnapshot }) => void;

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

  /** Registers callback invoked when an active player's server clock expires. */
  setClockTimeoutHandler(handler: (code: string, payload: { over: GameOverInfo; clock: ClockSnapshot }) => void): void {
    this.onClockTimeout = handler;
  }

  /** Seat a player or reconnect an existing seat when returning/refreshing with matching token. */
  async join(
    socket: Socket,
    data: { code: string; color: Color; token: string; username: string; gameId?: string; timeControl?: string },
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
      const now = Date.now();
      existingSlot.lastMoveAt = now;
      // Both seats are now filled and connected: start White's clock authoritatively on the server.
      existingSlot.activeClockColor = 'w';
      existingSlot.clockLastStartedAt = now;
      this.scheduleTimeoutTimer(existingSlot, now);
      this.recentlyEnded.delete(code);
      this.bySocket.set(socket.id, code);
      await socket.join(code);
      return {
        ok: true,
        role: 'joined',
        started: true,
        color: 'b',
        state: this.buildSyncState(existingSlot, 'b', 'joined', now),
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
    // Only the room creator can choose the time control; invalid/missing defaults to Rapid 10 min.
    const timeControl = normalizeTimeControl(data.timeControl);
    const now = Date.now();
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
      timeControl,
      whiteRemainingMs: timeControl.initialMs,
      blackRemainingMs: timeControl.initialMs,
      activeClockColor: null,
      clockLastStartedAt: null,
      lastMoveAt: now,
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
      state: this.buildSyncState(slot, 'w', 'created', now),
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

  /** Returns a live server-timestamped clock snapshot for the room a socket belongs to. */
  getClockSnapshotBySocket(socketId: string): ClockSnapshot | null {
    const code = this.bySocket.get(socketId);
    const slot = code ? this.slots.get(code) : undefined;
    return slot ? this.computeClockSnapshot(slot, Date.now()) : null;
  }

  /** Returns a live server-timestamped clock snapshot by room code (primarily for tests/diagnostics). */
  getClockSnapshot(code: string): ClockSnapshot | null {
    const slot = this.slots.get(code);
    return slot ? this.computeClockSnapshot(slot, Date.now()) : null;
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

    // Before validating the move, settle server elapsed time so a flagged player cannot move past 0ms.
    const now = Date.now();
    if (slot.activeClockColor === color && slot.clockLastStartedAt !== null) {
      const elapsedMs = Math.max(0, now - slot.clockLastStartedAt);
      const currentRemaining = color === 'w' ? slot.whiteRemainingMs : slot.blackRemainingMs;
      if (currentRemaining - elapsedMs <= 0) {
        const over = this.expireClock(slot, color, now);
        return {
          ok: false,
          reason: 'gameOver',
          fen: slot.chess.fen(),
          over,
          clock: this.computeClockSnapshot(slot, now),
        };
      }
    }

    const fenBefore = slot.chess.fen();
    let m;
    try {
      m = slot.chess.move({ from: input?.from, to: input?.to, promotion: input?.promotion ?? 'q' });
    } catch {
      // Illegal moves leave the clock running for the same player without deducting or switching.
      return { ok: false, reason: 'illegal', fen: fenBefore };
    }

    // Commit elapsed clock time for the moving player and apply configured increment (0s for current modes).
    if (slot.activeClockColor === color && slot.clockLastStartedAt !== null) {
      const elapsedMs = Math.max(0, now - slot.clockLastStartedAt);
      if (color === 'w') {
        slot.whiteRemainingMs = Math.max(1, slot.whiteRemainingMs - elapsedMs) + slot.timeControl.incrementMs;
      } else {
        slot.blackRemainingMs = Math.max(1, slot.blackRemainingMs - elapsedMs) + slot.timeControl.incrementMs;
      }
    }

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
      this.stopClock(slot);
      this.finish(slot, over);
      this.recordRecentlyEnded(slot);
    } else {
      // Switch active clock to the player whose turn it now is and arm the server timeout timer.
      slot.activeClockColor = slot.chess.turn();
      slot.clockLastStartedAt = now;
      this.scheduleTimeoutTimer(slot, now);
    }
    return {
      ok: true,
      move: { from: m.from, to: m.to, promotion: m.promotion },
      over,
      clock: this.computeClockSnapshot(slot, now),
    };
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

  private buildSyncState(
    slot: Slot,
    color: Color,
    role: 'created' | 'joined' | 'reconnected',
    now = Date.now(),
  ): GameSyncState {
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
      clock: this.computeClockSnapshot(slot, now),
    };
  }

  /** Computes remaining milliseconds from server timestamps without mutating running state. */
  private computeClockSnapshot(slot: Slot, now: number): ClockSnapshot {
    if (!slot.black || slot.ended || !slot.activeClockColor || slot.clockLastStartedAt === null) {
      return {
        timeControl: slot.timeControl,
        whiteRemainingMs: slot.whiteRemainingMs,
        blackRemainingMs: slot.blackRemainingMs,
        activeColor: null,
        running: false,
        serverNowMs: now,
      };
    }

    const elapsedMs = Math.max(0, now - slot.clockLastStartedAt);
    const whiteRemainingMs =
      slot.activeClockColor === 'w' ? Math.max(0, slot.whiteRemainingMs - elapsedMs) : slot.whiteRemainingMs;
    const blackRemainingMs =
      slot.activeClockColor === 'b' ? Math.max(0, slot.blackRemainingMs - elapsedMs) : slot.blackRemainingMs;

    return {
      timeControl: slot.timeControl,
      whiteRemainingMs,
      blackRemainingMs,
      activeColor: slot.activeClockColor,
      running: true,
      serverNowMs: now,
    };
  }

  /** Arms a single timeout timer for whichever side currently has the active clock. */
  private scheduleTimeoutTimer(slot: Slot, now = Date.now()): void {
    this.clearClockTimer(slot);
    if (slot.ended || !slot.black || !slot.activeClockColor || slot.clockLastStartedAt === null) return;

    const activeColor = slot.activeClockColor;
    const remainingMs = activeColor === 'w' ? slot.whiteRemainingMs : slot.blackRemainingMs;
    const elapsedMs = Math.max(0, now - slot.clockLastStartedAt);
    const delayMs = Math.max(1, remainingMs - elapsedMs);

    slot.timeoutTimer = setTimeout(() => {
      slot.timeoutTimer = undefined;
      const current = this.slots.get(slot.code);
      if (!current || current !== slot || current.ended || current.activeClockColor !== activeColor) return;
      if (current.clockLastStartedAt === null) return;

      const fireNow = Date.now();
      const totalElapsed = Math.max(0, fireNow - current.clockLastStartedAt);
      const baseRemaining = activeColor === 'w' ? current.whiteRemainingMs : current.blackRemainingMs;
      // Guard against early timer wakeups by re-arming if whole milliseconds remain.
      if (baseRemaining - totalElapsed > 0) {
        this.scheduleTimeoutTimer(current, fireNow);
        return;
      }

      const over = this.expireClock(current, activeColor, fireNow);
      const clock = this.computeClockSnapshot(current, fireNow);
      this.onClockTimeout?.(current.code, { over, clock });
    }, delayMs);
    slot.timeoutTimer.unref?.();
  }

  private clearClockTimer(slot: Slot): void {
    if (slot.timeoutTimer) {
      clearTimeout(slot.timeoutTimer);
      slot.timeoutTimer = undefined;
    }
  }

  private stopClock(slot: Slot, settleAtMs?: number): void {
    if (settleAtMs !== undefined && slot.activeClockColor && slot.clockLastStartedAt !== null) {
      const elapsedMs = Math.max(0, settleAtMs - slot.clockLastStartedAt);
      if (slot.activeClockColor === 'w') {
        slot.whiteRemainingMs = Math.max(0, slot.whiteRemainingMs - elapsedMs);
      } else {
        slot.blackRemainingMs = Math.max(0, slot.blackRemainingMs - elapsedMs);
      }
    }
    this.clearClockTimer(slot);
    slot.activeClockColor = null;
    slot.clockLastStartedAt = null;
  }

  /**
   * Resolves a clock expiration according to chess timeout rules:
   * - Opponent wins by timeout if they retain sufficient mating material.
   * - Otherwise (e.g. lone King, K+N, or K+B), the game is a draw by insufficient material.
   */
  private expireClock(slot: Slot, flaggedColor: Color, now: number): GameOverInfo {
    if (flaggedColor === 'w') {
      slot.whiteRemainingMs = 0;
    } else {
      slot.blackRemainingMs = 0;
    }
    this.clearClockTimer(slot);
    slot.activeClockColor = null;
    slot.clockLastStartedAt = null;

    const opponentColor: Color = flaggedColor === 'w' ? 'b' : 'w';
    const over: GameOverInfo = this.hasSufficientMatingMaterial(slot.chess, opponentColor)
      ? { result: opponentColor === 'w' ? 'white_win' : 'black_win', termination: 'timeout' }
      : { result: 'draw', termination: 'insufficient_material' };

    this.finish(slot, over);
    this.recordRecentlyEnded(slot);
    return over;
  }

  private hasSufficientMatingMaterial(chess: Chess, side: Color): boolean {
    const board = chess.board();
    let knights = 0;
    let bishops = 0;
    for (const row of board) {
      for (const sq of row) {
        if (!sq || sq.color !== side) continue;
        if (sq.type === 'p' || sq.type === 'r' || sq.type === 'q') return true;
        if (sq.type === 'n') knights++;
        if (sq.type === 'b') bishops++;
      }
    }
    return knights + bishops >= 2;
  }

  private abortDisconnectedMatch(slot: Slot, leftColor: Color): GameOverInfo | undefined {
    this.clearSeatTimers(slot);
    this.stopClock(slot, Date.now());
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
    this.clearClockTimer(slot);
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