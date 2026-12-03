import type { Server } from 'socket.io';
import type { GameSlotManager } from '../game/GameSlot';
import type { Color } from '../db/repositories';

export function registerSockets(io: Server, slots: GameSlotManager): void {
  io.on('connection', socket => {
    socket.on('joinGame', async (data: { code: string; color: Color; token: string; username: string }) => {
      try {
        const out = await slots.join(socket, { ...data, color: data?.color === 'b' ? 'b' : 'w' });
        if (!out.ok) {
          socket.emit('joinError', out.error);
          return;
        }
        const room = String(data.code).trim().slice(0, 64);
        if (out.started) io.to(room).emit('startGame');
      } catch (e) {
        console.error('joinGame failed', e);
        socket.emit('joinError', 'server');
      }
    });

    socket.on('move', (move: { from: string; to: string; promotion?: string }) => {
      const out = slots.applyMove(socket.id, move);
      if (!out.ok) {
        // Tell the sender to resync its board with the authoritative position.
        if (out.fen) socket.emit('moveRejected', { fen: out.fen });
        return;
      }
      const room = [...socket.rooms].find(r => r !== socket.id);
      if (!room) return;
      socket.to(room).emit('newMove', out.move);
      if (out.over) io.to(room).emit('gameOver', out.over);
    });

    socket.on('disconnect', () => {
      const out = slots.handleDisconnect(socket.id);
      // Only a live, started game is affected; finished/waiting games just free the slot.
      if (out?.over) {
        io.to(out.code).emit('gameOverDisconnect');
        io.to(out.code).emit('gameOver', out.over);
      }
    });
  });
}
