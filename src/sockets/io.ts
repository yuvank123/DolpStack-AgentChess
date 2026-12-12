import type { Server } from 'socket.io';
import type { GameSlotManager } from '../game/GameSlot';
import type { Color } from '../db/repositories';

export function registerSockets(io: Server, slots: GameSlotManager): void {
  // When a temporary disconnect exceeds the reconnect grace window, notify the remaining player.
  slots.setDisconnectTimeoutHandler((code, over) => {
    if (over) {
      const clock = slots.getClockSnapshot(code);
      if (clock) io.to(code).emit('clockSync', clock);
      io.to(code).emit('gameOverDisconnect');
      io.to(code).emit('gameOver', over);
    }
  });

  // When a player's server-authoritative clock hits 0ms, freeze clocks and finish the match.
  slots.setClockTimeoutHandler((code, payload) => {
    io.to(code).emit('clockSync', payload.clock);
    io.to(code).emit('gameOver', payload.over);
  });

  io.on('connection', socket => {
    socket.on('joinGame', async (data: { code: string; color: Color; token: string; username: string; gameId?: string; timeControl?: string }) => {
      try {
        const out = await slots.join(socket, { ...data, color: data?.color === 'b' ? 'b' : 'w' });
        if (!out.ok) {
          socket.emit('joinError', out.error);
          return;
        }
        const room = out.state.code;
        socket.emit('roomJoined', out.state);
        if (out.role === 'joined' && out.started) {
          io.to(room).emit('startGame', {
            whiteUsername: out.state.whiteUsername,
            blackUsername: out.state.blackUsername,
            clock: out.state.clock,
          });
        } else if (out.role === 'reconnected') {
          socket.to(room).emit('opponentConnection', {
            connected: true,
            username: out.color === 'w' ? out.state.whiteUsername : out.state.blackUsername,
          });
        }
      } catch (e) {
        console.error('joinGame failed', e);
        socket.emit('joinError', 'server');
      }
    });

    socket.on('move', (move: { from: string; to: string; promotion?: string }) => {
      const out = slots.applyMove(socket.id, move);
      if (!out.ok) {
        // Tell the sender to resync its board with the authoritative position or lock if ended.
        if (out.fen || out.reason === 'gameOver' || out.reason === 'noGame') {
          socket.emit('moveRejected', {
            fen: out.fen,
            reason: out.reason,
            clock: out.clock ?? slots.getClockSnapshotBySocket(socket.id) ?? undefined,
          });
        }
        if (out.over) {
          const room = [...socket.rooms].find(r => r !== socket.id);
          if (room) {
            if (out.clock) io.to(room).emit('clockSync', out.clock);
            io.to(room).emit('gameOver', out.over);
          }
        }
        return;
      }
      const room = [...socket.rooms].find(r => r !== socket.id);
      if (!room) return;
      socket.to(room).emit('newMove', out.move);
      // Broadcast authoritative clock state to both players so turns and timestamps stay synced.
      io.to(room).emit('clockSync', out.clock);
      if (out.over) io.to(room).emit('gameOver', out.over);
    });

    socket.on('leaveGame', async (ack?: () => void) => {
      const out = slots.handleLeave(socket.id);
      if (out) {
        await socket.leave(out.code);
        if (out.over) {
          const clock = slots.getClockSnapshot(out.code);
          if (clock) io.to(out.code).emit('clockSync', clock);
          io.to(out.code).emit('gameOverDisconnect');
          io.to(out.code).emit('gameOver', out.over);
        }
      }
      if (typeof ack === 'function') ack();
    });

    socket.on('disconnect', () => {
      const out = slots.handleDisconnect(socket.id);
      if (!out) return;
      if (out.reconnecting) {
        // Tell opponent the player disconnected temporarily rather than ending immediately.
        io.to(out.code).emit('opponentConnection', { connected: false });
      } else if (out.over) {
        io.to(out.code).emit('gameOverDisconnect');
        io.to(out.code).emit('gameOver', out.over);
      }
    });
  });
}
