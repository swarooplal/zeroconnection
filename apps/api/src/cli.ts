import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.js';
import { createPool, migrate } from './db.js';

const cmd = process.argv[2];
const cfg = loadConfig();
const db = createPool(cfg.DATABASE_URL);
try {
  if (cmd === 'migrate') {
    const applied = await migrate(db, fileURLToPath(new URL('../migrations', import.meta.url)));
    console.log(applied.length ? `Applied: ${applied.join(', ')}` : 'Database is up to date.');
  } else {
    console.error('Usage: cli.ts migrate');
    process.exitCode = 1;
  }
} finally {
  await db.end();
}
