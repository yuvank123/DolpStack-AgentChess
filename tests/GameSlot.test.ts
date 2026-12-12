import { describe, it, expect, vi, afterEach } from 'vitest';
import type { Socket } from 'socket.io';
import { InMemoryGameRepo, InMemoryMoveRepo, InMemoryUserRepo } from '../src/db/repositories';
import { GameSlotManager } from '../src/game/GameSlot';

function mockSocket(id: string): Socket {
  return {
    id,
    join: vi.fn(async () => {}),
    leave: vi.fn(async () => {}),
  } as unknown as Socket;
}

function createInMemoryManager() {
  return new GameSlotManager(
    new InMemoryUserRepo(),
    new InMemoryGameRepo(),
    new InMemoryMoveRepo(),
    () => {},
  );
}

describe('GameSlotManager reconnection & finished-match protection', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('rejects finished-room rejoin attempts and moves after a player leaves', async () => {
    const slots = createInMemoryManager();
    const sWhite = mockSocket('sock-w1');
    const sBlack = mockSocket('sock-b1');

    const createRes = await slots.join(sWhite, { code: 'room-101', color: 'w', token: 'tok-a', username: 'Alice' });
    expect(createRes.ok).toBe(true);
    if (!createRes.ok) return;

    const joinRes = await slots.join(sBlack, { code: 'room-101', color: 'b', token: 'tok-b', username: 'Bob' });
    expect(joinRes.ok).toBe(true);

    // Legal opening move before leave
    const moveRes = slots.applyMove('sock-w1', { from: 'e2', to: 'e4' });
    expect(moveRes.ok).toBe(true);

    // Player A intentionally leaves
    const leaveRes = slots.handleLeave('sock-w1');
    expect(leaveRes?.over).toEqual({ result: 'black_win', termination: 'disconnect' });

    // Departed Player A cannot make moves
    const deadWhiteMove = slots.applyMove('sock-w1', { from: 'd2', to: 'd4' });
    expect(deadWhiteMove.ok).toBe(false);

    // Remaining winner Player B cannot make further moves either
    const postLeaveBlackMove = slots.applyMove('sock-b1', { from: 'e7', to: 'e5' });
    expect(postLeaveBlackMove).toEqual({
      ok: false,
      reason: 'gameOver',
      fen: expect.any(String),
    });

    // Player A cannot rejoin via old gameId OR via old code+token without gameId
    const rejoinWithId = await slots.join(mockSocket('sock-w2'), {
      code: 'room-101',
      color: 'w',
      token: 'tok-a',
      username: 'Alice',
      gameId: createRes.state.gameId,
    });
    expect(rejoinWithId).toEqual({ ok: false, error: 'roomExpired' });

    const rejoinWithoutId = await slots.join(mockSocket('sock-w3'), {
      code: 'room-101',
      color: 'w',
      token: 'tok-a',
      username: 'Alice',
    });
    expect(rejoinWithoutId).toEqual({ ok: false, error: 'roomExpired' });

    // Even after winner Player B leaves and cleans up the live map, old participant cannot revive room-101
    slots.handleLeave('sock-b1');
    const reviveAfterCleanup = await slots.join(mockSocket('sock-w4'), {
      code: 'room-101',
      color: 'w',
      token: 'tok-a',
      username: 'Alice',
    });
    expect(reviveAfterCleanup).toEqual({ ok: false, error: 'roomExpired' });
  });

  it('reconnects active players within the grace window and expires after timeout', async () => {
    vi.useFakeTimers();
    const timeoutSpy = vi.fn();
    const slots = createInMemoryManager();
    slots.setDisconnectTimeoutHandler(timeoutSpy);

    const createRes = await slots.join(mockSocket('sock-w1'), {
      code: 'room-202',
      color: 'w',
      token: 'tok-a',
      username: 'Alice',
    });
    expect(createRes.ok).toBe(true);
    if (!createRes.ok) return;

    await slots.join(mockSocket('sock-b1'), {
      code: 'room-202',
      color: 'b',
      token: 'tok-b',
      username: 'Bob',
    });

    slots.applyMove('sock-w1', { from: 'e2', to: 'e4' });

    // Simulate browser refresh disconnect on White
    const disc = slots.handleDisconnect('sock-w1');
    expect(disc).toEqual({ code: 'room-202', reconnecting: true });

    // Reconnect within grace window restores game state cleanly
    vi.advanceTimersByTime(1000);
    const reconnect = await slots.join(mockSocket('sock-w2'), {
      code: 'room-202',
      color: 'w',
      token: 'tok-a',
      username: 'Alice',
      gameId: createRes.state.gameId,
    });
    expect(reconnect.ok).toBe(true);
    if (reconnect.ok) {
      expect(reconnect.role).toBe('reconnected');
      expect(reconnect.state.moves).toHaveLength(1);
      expect(reconnect.state.started).toBe(true);
    }

    // Advance past original timer; reconnect must have cancelled abort
    vi.advanceTimersByTime(20_000);
    expect(timeoutSpy).not.toHaveBeenCalled();

    // Now simulate permanent disconnect exceeding 15s grace window
    slots.handleDisconnect('sock-w2');
    vi.advanceTimersByTime(15_001);
    expect(timeoutSpy).toHaveBeenCalledWith('room-202', { result: 'black_win', termination: 'disconnect' });

    const lateRejoin = await slots.join(mockSocket('sock-w3'), {
      code: 'room-202',
      color: 'w',
      token: 'tok-a',
      username: 'Alice',
      gameId: createRes.state.gameId,
    });
    expect(lateRejoin).toEqual({ ok: false, error: 'roomExpired' });
  });
});

describe('GameSlotManager authoritative chess clocks', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('supports Rapid 10|0, Rapid 15|0, Blitz 5|0, falls back to 10|0, and prevents joiner override', async () => {
    const slots = createInMemoryManager();

    const rapid10 = await slots.join(mockSocket('s-r10'), {
      code: 'tc-default',
      color: 'w',
      token: 'tok-1',
      username: 'W1',
    });
    expect(rapid10.ok).toBe(true);
    if (rapid10.ok) {
      expect(rapid10.state.clock.timeControl.id).toBe('rapid_10');
      expect(rapid10.state.clock.whiteRemainingMs).toBe(600_000);
      expect(rapid10.state.clock.blackRemainingMs).toBe(600_000);
      expect(rapid10.state.clock.running).toBe(false);
    }

    const rapid15 = await slots.join(mockSocket('s-r15'), {
      code: 'tc-15',
      color: 'w',
      token: 'tok-2',
      username: 'W2',
      timeControl: 'rapid_15',
    });
    expect(rapid15.ok).toBe(true);
    if (rapid15.ok) {
      expect(rapid15.state.clock.timeControl.id).toBe('rapid_15');
      expect(rapid15.state.clock.whiteRemainingMs).toBe(900_000);
      expect(rapid15.state.clock.blackRemainingMs).toBe(900_000);
    }

    const unknownFallback = await slots.join(mockSocket('s-unk'), {
      code: 'tc-unk',
      color: 'w',
      token: 'tok-3',
      username: 'W3',
      timeControl: 'bullet_1',
    });
    expect(unknownFallback.ok).toBe(true);
    if (unknownFallback.ok) {
      expect(unknownFallback.state.clock.timeControl.id).toBe('rapid_10');
      expect(unknownFallback.state.clock.whiteRemainingMs).toBe(600_000);
    }

    const blitzWhite = await slots.join(mockSocket('s-bw'), {
      code: 'tc-blitz',
      color: 'w',
      token: 'tok-bw',
      username: 'BlitzW',
      timeControl: 'blitz_5',
    });
    expect(blitzWhite.ok).toBe(true);

    // Joiner passing another timeControl must still inherit creator's Blitz 5 min room setting
    const blitzBlack = await slots.join(mockSocket('s-bb'), {
      code: 'tc-blitz',
      color: 'b',
      token: 'tok-bb',
      username: 'BlitzB',
      timeControl: 'rapid_15',
    });
    expect(blitzBlack.ok).toBe(true);
    if (blitzBlack.ok) {
      expect(blitzBlack.state.clock.timeControl.id).toBe('blitz_5');
      expect(blitzBlack.state.clock.whiteRemainingMs).toBe(300_000);
      expect(blitzBlack.state.clock.blackRemainingMs).toBe(300_000);
      expect(blitzBlack.state.clock.running).toBe(true);
      expect(blitzBlack.state.clock.activeColor).toBe('w');
    }
  });

  it('ticks only active clock, switches only on valid moves, and preserves clocks across reconnect', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
    const slots = createInMemoryManager();

    await slots.join(mockSocket('w1'), {
      code: 'clk-1',
      color: 'w',
      token: 'tok-w',
      username: 'White',
      timeControl: 'blitz_5',
    });

    // Waiting for opponent: clocks do not tick
    vi.advanceTimersByTime(10_000);
    expect(slots.getClockSnapshot('clk-1')?.whiteRemainingMs).toBe(300_000);
    expect(slots.getClockSnapshot('clk-1')?.running).toBe(false);

    await slots.join(mockSocket('b1'), {
      code: 'clk-1',
      color: 'b',
      token: 'tok-b',
      username: 'Black',
    });

    vi.advanceTimersByTime(5_000);
    const beforeIllegal = slots.getClockSnapshot('clk-1');
    expect(beforeIllegal?.whiteRemainingMs).toBe(295_000);
    expect(beforeIllegal?.blackRemainingMs).toBe(300_000);
    expect(beforeIllegal?.activeColor).toBe('w');

    // Illegal move does not switch clocks
    const illegalRes = slots.applyMove('w1', { from: 'e2', to: 'e5' });
    expect(illegalRes).toEqual({ ok: false, reason: 'illegal', fen: expect.any(String) });
    expect(slots.getClockSnapshot('clk-1')?.activeColor).toBe('w');

    // Valid move commits White's elapsed time and starts Black's clock
    const validWhite = slots.applyMove('w1', { from: 'e2', to: 'e4' });
    expect(validWhite.ok).toBe(true);
    if (validWhite.ok) {
      expect(validWhite.clock.whiteRemainingMs).toBe(295_000);
      expect(validWhite.clock.blackRemainingMs).toBe(300_000);
      expect(validWhite.clock.activeColor).toBe('b');
      expect(validWhite.clock.running).toBe(true);
    }

    // Duplicate/out-of-turn White emit cannot modify clocks
    const dupWhite = slots.applyMove('w1', { from: 'd2', to: 'd4' });
    expect(dupWhite.ok).toBe(false);
    expect(slots.getClockSnapshot('clk-1')?.activeColor).toBe('b');

    // Black disconnects briefly (browser refresh) -> clock keeps running and does NOT reset
    vi.advanceTimersByTime(3_000);
    slots.handleDisconnect('b1');
    vi.advanceTimersByTime(2_000);

    const blackReconnect = await slots.join(mockSocket('b2'), {
      code: 'clk-1',
      color: 'b',
      token: 'tok-b',
      username: 'Black',
    });
    expect(blackReconnect.ok).toBe(true);
    if (blackReconnect.ok) {
      expect(blackReconnect.role).toBe('reconnected');
      expect(blackReconnect.state.clock.whiteRemainingMs).toBe(295_000);
      expect(blackReconnect.state.clock.blackRemainingMs).toBe(295_000);
      expect(blackReconnect.state.clock.activeColor).toBe('b');
      expect(blackReconnect.state.clock.running).toBe(true);
    }
  });

  it('ends match on timeout win and freezes clocks', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
    const clockTimeoutSpy = vi.fn();
    const slots = createInMemoryManager();
    slots.setClockTimeoutHandler(clockTimeoutSpy);

    await slots.join(mockSocket('tw1'), {
      code: 'clk-timeout',
      color: 'w',
      token: 'tok-tw',
      username: 'White',
      timeControl: 'blitz_5',
    });
    await slots.join(mockSocket('tb1'), {
      code: 'clk-timeout',
      color: 'b',
      token: 'tok-tb',
      username: 'Black',
    });

    vi.advanceTimersByTime(300_000);

    expect(clockTimeoutSpy).toHaveBeenCalledTimes(1);
    const [roomCode, payload] = clockTimeoutSpy.mock.calls[0]!;
    expect(roomCode).toBe('clk-timeout');
    expect(payload.over).toEqual({ result: 'black_win', termination: 'timeout' });
    expect(payload.clock.whiteRemainingMs).toBe(0);
    expect(payload.clock.blackRemainingMs).toBe(300_000);
    expect(payload.clock.running).toBe(false);

    // No further moves allowed after timeout
    const afterTimeoutMove = slots.applyMove('tw1', { from: 'e2', to: 'e4' });
    expect(afterTimeoutMove.ok).toBe(false);
    expect(afterTimeoutMove).toEqual({ ok: false, reason: 'gameOver', fen: expect.any(String) });
  });

  it('awards draw by insufficient_material when opponent on timeout lacks mating material', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
    const clockTimeoutSpy = vi.fn();
    const slots = createInMemoryManager();
    slots.setClockTimeoutHandler(clockTimeoutSpy);

    await slots.join(mockSocket('iw1'), {
      code: 'clk-insuff',
      color: 'w',
      token: 'tok-iw',
      username: 'White',
      timeControl: 'blitz_5',
    });
    await slots.join(mockSocket('ib1'), {
      code: 'clk-insuff',
      color: 'b',
      token: 'tok-ib',
      username: 'Black',
    });

    // Legal move sequence capturing all Black pieces so Black ends with only its King while White's clock runs
    const sequence: Array<['iw1' | 'ib1', string, string]> = [
      ['iw1', 'e2', 'e4'], ['ib1', 'e7', 'e5'],
      ['iw1', 'd1', 'h5'], ['ib1', 'd7', 'd5'],
      ['iw1', 'h5', 'e5'], ['ib1', 'f8', 'e7'],
      ['iw1', 'e5', 'g7'], ['ib1', 'e7', 'f6'],
      ['iw1', 'g7', 'h8'], ['ib1', 'f6', 'h4'],
      ['iw1', 'h8', 'g8'], ['ib1', 'e8', 'd7'],
      ['iw1', 'g8', 'd8'], ['ib1', 'd7', 'c6'],
      ['iw1', 'd8', 'c8'], ['ib1', 'a7', 'a6'],
      ['iw1', 'c8', 'b8'], ['ib1', 'a8', 'a7'],
      ['iw1', 'b8', 'a7'], ['ib1', 'c6', 'd6'],
      ['iw1', 'a7', 'a6'], ['ib1', 'c7', 'c6'],
      ['iw1', 'a6', 'b7'], ['ib1', 'h4', 'd8'],
      ['iw1', 'b7', 'c6'], ['ib1', 'd6', 'e5'],
      ['iw1', 'c6', 'd5'], ['ib1', 'e5', 'f6'],
      ['iw1', 'd5', 'd8'], ['ib1', 'f6', 'e6'],
      ['iw1', 'd8', 'f8'], ['ib1', 'h7', 'h6'],
      ['iw1', 'f8', 'f7'], ['ib1', 'e6', 'd6'],
      ['iw1', 'f7', 'g7'], ['ib1', 'd6', 'e6'],
      ['iw1', 'g7', 'h6'], ['ib1', 'e6', 'd7'],
    ];

    for (const [sock, from, to] of sequence) {
      const res = slots.applyMove(sock, { from, to });
      expect(res.ok).toBe(true);
    }

    // White's turn with full White material vs lone Black King; White flags -> draw
    vi.advanceTimersByTime(300_000);
    expect(clockTimeoutSpy).toHaveBeenCalledTimes(1);
    const [, payload] = clockTimeoutSpy.mock.calls[0]!;
    expect(payload.over).toEqual({ result: 'draw', termination: 'insufficient_material' });
    expect(payload.clock.running).toBe(false);
  });
});
