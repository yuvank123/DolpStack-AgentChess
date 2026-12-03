import type { Pool } from 'pg';
import { config } from '../config';
import { runExport } from './exporter';

/** Optional in-process periodic export. Returns a stop function. */
export function startExportScheduler(pool: Pool): () => void {
  const minutes = config.exportEveryMinutes;
  if (minutes <= 0) return () => {};
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try { await runExport(pool); }
    catch (e) { console.error('Scheduled export failed', e); }
    finally { running = false; }
  }, minutes * 60_000);
  console.log(`Export scheduler: every ${minutes} min`);
  return () => clearInterval(timer);
}
