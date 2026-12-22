// One-time setup: checks Postgres, creates the database, writes apps/api/.env with fresh secrets.
// Run with:  node scripts/setup.mjs
import { randomBytes } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { userInfo } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = fileURLToPath(new URL('..', import.meta.url));
const require = createRequire(root + 'apps/api/package.json');
const pg = require('pg');
const envPath = root + 'apps/api/.env';

const ask = async (q, def = '') => {
  if (process.env.ZC_NONINTERACTIVE) return def;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const a = (await rl.question(q)).trim();
  rl.close();
  return a || def;
};
const rnd = (n) => randomBytes(n).toString('base64url');

if (existsSync(envPath) && !process.argv.includes('--force')) {
  console.log('\nSetup was already done (apps/api/.env exists). Nothing changed.\nTo redo it, run:  node scripts/setup.mjs --force\n');
  process.exit(0);
}

console.log('\n=== ZeroConnection setup ===\n');
const mac = process.platform === 'darwin';
let user = process.env.ZC_PG_USER ?? 'postgres';
let password;
if (mac) {
  // Postgres.app: the database user is your Mac user name and there is normally no password.
  user = process.env.ZC_PG_USER ?? (await ask(`PostgreSQL user [${userInfo().username}]: `, userInfo().username));
  password = process.env.ZC_PG_PASSWORD ?? (await ask('PostgreSQL password (just press Enter if you never set one): '));
} else {
  console.log('This needs the password you chose for the "postgres" user when you installed PostgreSQL.');
  password = process.env.ZC_PG_PASSWORD ?? (await ask('PostgreSQL password: '));
}
const host = 'localhost';
const port = Number(process.env.ZC_PG_PORT ?? (await ask('PostgreSQL port [5432]: ', '5432')));
const DB = 'zeroconnection';

const admin = new pg.Client({ host, port, user, password: password || undefined, database: 'postgres' });
try {
  await admin.connect();
} catch (e) {
  const msg = String(e.message || e);
  console.error('\nCould not connect to PostgreSQL: ' + msg);
  if (/password authentication/i.test(msg)) console.error('-> The password is wrong. Try again with the password you set during the PostgreSQL install.');
  else if (/ECONNREFUSED|timeout/i.test(msg)) console.error(mac
    ? '-> PostgreSQL is not running. Open the Postgres.app (elephant icon), click "Initialize" or "Start", then run setup again.'
    : '-> PostgreSQL is not running (or uses another port). Open "Services" in Windows and start "postgresql-x64-..." then run setup again.');
  else if (/role .* does not exist/i.test(msg)) console.error('-> That PostgreSQL user does not exist. On a Mac use your Mac user name (shown in the question).');
  process.exit(1);
}
const exists = await admin.query('select 1 from pg_database where datname = $1', [DB]);
if (!exists.rowCount) {
  await admin.query(`create database ${DB}`);
  console.log(`Created database "${DB}".`);
} else console.log(`Database "${DB}" already exists, reusing it.`);
await admin.end();

const adminEmail = 'admin@zeroconnection.local';
const adminPassword = rnd(9); // 12 characters
writeFileSync(
  envPath,
  `NODE_ENV=development
PORT=4000
DATABASE_URL=postgres://${encodeURIComponent(user)}${password ? ':' + encodeURIComponent(password) : ''}@${host}:${port}/${DB}
JWT_SECRET=${rnd(48)}
OTP_PEPPER=${rnd(24)}
MEDIA_SECRET=${rnd(48)}
MEDIA_DIR=./media
PUBLIC_BASE_URL=http://localhost:4000
CORS_ORIGINS=http://localhost:5173,http://localhost:5174
ACCESS_TTL_MIN=15
REFRESH_TTL_DAYS=30
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=
GOOGLE_CLIENT_IDS=
SMS_PROVIDER=console
MSG91_AUTH_KEY=
MSG91_TEMPLATE_ID=
ADMIN_EMAIL=${adminEmail}
ADMIN_PASSWORD=${adminPassword}
`,
);
console.log(`
Setup finished. Settings saved in apps/api/.env (keep that file private).

  Admin panel:  http://localhost:5174
  Admin email:  ${adminEmail}
  Password:     ${adminPassword}

Now run everything:  ${mac ? 'double-click start.command' : 'double-click start.bat'}
`);
