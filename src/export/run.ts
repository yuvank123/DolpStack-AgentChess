import { createPool } from '../db/pool';
import { runExport } from './exporter';

const pool = createPool();
runExport(pool)
  .catch(e => { console.error(e); process.exitCode = 1; })
  .finally(() => pool.end());
