import fs from 'fs';
import path from 'path';
import type { Pool } from 'pg';
import { createPool } from './pool';

const MIGRATIONS_DIR = path.join(__dirname, '..', '..', 'db', 'migrations');

/** Applies any *.sql files not yet recorded in schema_migrations, in filename order. */
export async function migrate(pool: Pool): Promise<string[]> {
  await pool.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
  const done = new Set((await pool.query('SELECT name FROM schema_migrations')).rows.map(r => r.name));
  const files = fs.readdirSync(MIGRATIONS_DIR).filter(f => f.endsWith('.sql')).sort();
  const applied: string[] = [];
  for (const file of files) {
    if (done.has(file)) continue;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'));
      await client.query('INSERT INTO schema_migrations(name) VALUES ($1)', [file]);
      await client.query('COMMIT');
      applied.push(file);
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }
  return applied;
}

if (require.main === module) {
  const pool = createPool();
  migrate(pool)
    .then(a => console.log(a.length ? `Applied: ${a.join(', ')}` : 'Database up to date'))
    .catch(e => { console.error(e); process.exitCode = 1; })
    .finally(() => pool.end());
}
