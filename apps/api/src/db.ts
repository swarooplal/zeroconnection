import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';

pg.types.setTypeParser(20, (v) => Number(v)); // bigint -> number (counts, sums are small)
pg.types.setTypeParser(1700, (v) => Number(v)); // numeric -> number

export type Db = pg.Pool;
export type Q = pg.Pool | pg.PoolClient;

export function createPool(url: string): Db {
  const pool = new pg.Pool({ connectionString: url, max: 10 });
  // An idle connection can be killed (database restart, network blip). Without this
  // listener Node treats the event as an uncaught exception and the whole API crashes.
  pool.on('error', (err) => console.error('[db] idle client error:', err.message));
  return pool;
}

export async function tx<T>(pool: Db, fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const r = await fn(c);
    await c.query('COMMIT');
    return r;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

export async function migrate(pool: Db, dir: string): Promise<string[]> {
  await pool.query('create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())');
  const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  const applied: string[] = [];
  for (const f of files) {
    const done = await pool.query('select 1 from schema_migrations where name = $1', [f]);
    if (done.rowCount) continue;
    await tx(pool, async (c) => {
      await c.query(readFileSync(join(dir, f), 'utf8'));
      await c.query('insert into schema_migrations (name) values ($1)', [f]);
    });
    applied.push(f);
  }
  return applied;
}
