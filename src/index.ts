import { config } from './config';
import { createPool } from './db/pool';
import { migrate } from './db/migrate';
import { createServer } from './server';
import { startExportScheduler } from './export/scheduler';
import { createExportTrigger } from './export/trigger';
import { sheetsConfigured } from './export/sheets';

async function main() {
  const pool = createPool();
  const applied = await migrate(pool);
  if (applied.length) console.log(`Applied migrations: ${applied.join(', ')}`);

  // Automatic export: every time a game ends, push ALL data to the Google Sheet (debounced).
  const trigger = sheetsConfigured(config.google) ? createExportTrigger(pool) : null;
  if (trigger) console.log('Auto export: Google Sheet will sync after each game ends');
  else console.log('Auto export disabled (set GOOGLE_SHEET_ID + GOOGLE_SERVICE_ACCOUNT_JSON to enable)');

  const { server, io, slots } = createServer(pool, () => trigger?.notifyGameEnded());
  server.listen(config.port, () => console.log(`Server listening on port ${config.port}`));

  // Optional timer-based export (EXPORT_EVERY_MINUTES > 0). Safe to keep alongside the trigger.
  const stopScheduler = startExportScheduler(pool);

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log('Shutting down...');
    stopScheduler();
    io.close();
    await slots.drain();
    try { await trigger?.flushNow(); } catch (e) { console.error('Final export failed', e); }
    await pool.end();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch(e => { console.error(e); process.exit(1); });