import { Pool } from 'pg';
import { config } from '../config';

export function createPool(connectionString = config.databaseUrl): Pool {
  return new Pool({
    connectionString,
    ssl: config.databaseSsl ? { rejectUnauthorized: false } : undefined,
    max: 10,
  });
}
