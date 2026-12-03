import http from 'http';
import path from 'path';
import express from 'express';
import { engine } from 'express-handlebars';
import { Server } from 'socket.io';
import type { Pool } from 'pg';
import {
  UserRepo, GameRepo, MoveRepo,
  InMemoryUserRepo, InMemoryGameRepo, InMemoryMoveRepo
} from './db/repositories';
import { GameSlotManager } from './game/GameSlot';
import { registerSockets } from './sockets/io';
import { registerRoutes } from './routes/routes';

const ROOT = path.join(__dirname, '..');

/** onGameEnded is called after a game's final state is saved (used for the automatic Google Sheet export). */
export function createServer(pool?: Pool | null, onGameEnded?: () => void) {
  const app = express();
  const server = http.createServer(app);
  const io = new Server(server);

  const userRepo = pool ? new UserRepo(pool) : new InMemoryUserRepo();
  const gameRepo = pool ? new GameRepo(pool) : new InMemoryGameRepo();
  const moveRepo = pool ? new MoveRepo(pool) : new InMemoryMoveRepo();
  const slots = new GameSlotManager(userRepo, gameRepo, moveRepo, console.error, onGameEnded);

  app.engine('html', engine({
    extname: '.html',
    partialsDir: path.join(ROOT, 'front', 'views', 'partials'),
    defaultLayout: false,
    helpers: {
      eq: (a: unknown, b: unknown) => a === b,
    },
  }));
  app.set('view engine', 'html');
  app.set('views', path.join(ROOT, 'front', 'views'));
  app.use('/public', express.static(path.join(ROOT, 'front', 'public')));

  registerRoutes(app, slots, gameRepo);
  registerSockets(io, slots);

  return { app, server, io, slots };
}