import { fileURLToPath } from 'node:url';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { createPool, migrate } from './db.js';
import { createGoogleVerifier } from './services/google.js';
import { createRazorpay } from './services/razorpay.js';
import { createSms } from './services/sms.js';

const cfg = loadConfig();
const db = createPool(cfg.DATABASE_URL);
const dir = fileURLToPath(new URL('../migrations', import.meta.url));
await migrate(db, dir);
const { app, services } = await buildApp({ cfg, db, sms: createSms(cfg), google: createGoogleVerifier(cfg), razorpay: createRazorpay(cfg) });
await services.admin.ensureOwner();
await app.listen({ port: cfg.PORT, host: '0.0.0.0' });

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, async () => {
    await app.close();
    await db.end();
    process.exit(0);
  });
}
