import type { Pool } from 'pg';
import { runExport } from './exporter';

const DEBOUNCE_MS = 10_000;  // let a burst of finishing games collapse into one export
const MIN_GAP_MS = 30_000;   // stay under the Google Sheets API quota
const MAX_FAILURES = 5;      // stop retrying after this many failures in a row (next game end restarts it)

/**
 * Debounced, single-flight export trigger.
 *  - notifyGameEnded() marks data as changed and schedules an export.
 *  - Many games ending close together produce ONE export.
 *  - Only one export runs at a time; a game ending mid-export triggers a follow-up run.
 */
export function createExportTrigger(pool: Pool, log: (m: string) => void = console.log) {
  let timer: NodeJS.Timeout | null = null;
  let running = false;
  let dirty = false;
  let lastStart = 0;
  let failures = 0;

  function schedule() {
    if (timer || running) return;
    const wait = Math.max(DEBOUNCE_MS, lastStart + MIN_GAP_MS - Date.now());
    timer = setTimeout(flush, wait);
  }

  async function flush() {
    timer = null;
    if (running || !dirty) return;
    running = true;
    dirty = false;
    lastStart = Date.now();
    try {
      // Google Sheet only: no local xlsx/csv folder on automatic runs.
      await runExport(pool, log, { writeFiles: false });
      failures = 0;
    } catch (e) {
      failures++;
      console.error(`Auto export failed (${failures}/${MAX_FAILURES})`, e);
      if (failures < MAX_FAILURES) dirty = true; // keep the change so it retries
    } finally {
      running = false;
      if (dirty) schedule(); // a game ended during the export, or it failed
    }
  }

  return {
    /** Call after a game's end has been committed to Postgres. */
    notifyGameEnded() {
      failures = 0;
      dirty = true;
      schedule();
    },
    /** Call on shutdown so a pending change isn't lost. */
    async flushNow() {
      if (timer) clearTimeout(timer);
      timer = null;
      if (dirty) await flush();
    },
  };
}