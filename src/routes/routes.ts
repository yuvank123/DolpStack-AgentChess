import type { Express, Request } from 'express';
import type { GameSlotManager } from '../game/GameSlot';
import type { GameRepo, InMemoryGameRepo } from '../db/repositories';

/** Reads the guest token cookie mirrored by common.ts so route guards recognize refreshing owners. */
function readTokenCookie(req: Request): string | undefined {
  const raw = req.headers.cookie;
  if (!raw) return undefined;
  for (const part of raw.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    if (key === 'dolpbrain_token') {
      try {
        return decodeURIComponent(part.slice(eq + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

export function registerRoutes(app: Express, slots: GameSlotManager, games: GameRepo | InMemoryGameRepo): void {
  app.get('/', (_req, res) => {
    res.render('index');
  });

  app.get('/white', async (req, res, next) => {
    try {
      const code = String(req.query.code ?? '').trim();
      if (!code) return res.redirect('/?error=invalidCode');
      const token = readTokenCookie(req);
      // Allow the seated White owner to reload /white?code=... without tripping codeInUse.
      if (slots.canAccessWhite(code, token)) {
        return res.render('game', { color: 'white' });
      }
      if (slots.hasActiveOrWaitingSlot(code) || await games.isLive(code)) {
        return res.redirect('/?error=codeInUse');
      }
      res.render('game', { color: 'white' });
    } catch (e) { next(e); }
  });

  app.get('/black', (req, res) => {
    const code = String(req.query.code ?? '').trim();
    const token = readTokenCookie(req);
    if (!code || !slots.canAccessBlack(code, token)) return res.redirect('/?error=invalidCode');
    res.render('game', { color: 'black' });
  });

  app.get('/healthz', (_req, res) => { res.json({ ok: true }); });
}
