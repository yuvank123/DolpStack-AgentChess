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
