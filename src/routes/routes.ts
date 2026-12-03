import type { Express } from 'express';
import type { GameSlotManager } from '../game/GameSlot';
import type { GameRepo, InMemoryGameRepo } from '../db/repositories';

export function registerRoutes(app: Express, slots: GameSlotManager, games: GameRepo | InMemoryGameRepo): void {
  app.get('/', (_req, res) => {
    res.render('index');
  });

  app.get('/white', async (req, res, next) => {
    try {
      const code = String(req.query.code ?? '').trim();
      if (!code) return res.redirect('/?error=invalidCode');
      if (await games.isLive(code)) return res.redirect('/?error=codeInUse');
      res.render('game', { color: 'white' });
    } catch (e) { next(e); }
  });

  app.get('/black', (req, res) => {
    const code = String(req.query.code ?? '').trim();
    if (!code || !slots.hasOpenSlot(code)) return res.redirect('/?error=invalidCode');
    res.render('game', { color: 'black' });
  });

  app.get('/healthz', (_req, res) => { res.json({ ok: true }); });
}
