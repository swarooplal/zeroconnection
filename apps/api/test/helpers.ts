import { randomBytes, createHmac } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { buildApp } from '../src/app.js';
import { loadConfig, type Config } from '../src/config.js';
import { createPool, migrate } from '../src/db.js';
import type { GoogleIdentity, GoogleVerifier } from '../src/services/google.js';
import type { RazorpayClient } from '../src/services/razorpay.js';
import type { SmsProvider } from '../src/services/sms.js';

const BASE = process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432';
export const RZP_SECRET = 'test_rzp_secret_value';
export const WEBHOOK_SECRET = 'test_webhook_secret';

export class CapturingSms implements SmsProvider {
  codes = new Map<string, string>();
  async sendOtp(mobile: string, code: string) {
    this.codes.set(mobile, code);
  }
}

export class FakeGoogle implements GoogleVerifier {
  identities = new Map<string, GoogleIdentity>();
  async verify(token: string) {
    const i = this.identities.get(token);
    if (!i) throw new Error('bad token');
    return i;
  }
}

export class CountingRazorpay implements RazorpayClient {
  n = 0;
  async createOrder() {
    return { id: `order_test_${++this.n}_${randomBytes(4).toString('hex')}` };
  }
}

export async function setup() {
  const name = 'zc_t_' + randomBytes(5).toString('hex');
  const admin = new pg.Client({ connectionString: `${BASE}/postgres` });
  await admin.connect();
  await admin.query(`create database ${name}`);
  await admin.end();

  const mediaDir = mkdtempSync(join(tmpdir(), 'zc-media-'));
  const cfg: Config = loadConfig({
    NODE_ENV: 'test',
    DATABASE_URL: `${BASE}/${name}`,
    JWT_SECRET: 'j'.repeat(40),
    OTP_PEPPER: 'p'.repeat(20),
    MEDIA_SECRET: 'm'.repeat(40),
    MEDIA_DIR: mediaDir,
    PUBLIC_BASE_URL: 'http://test.local',
    RAZORPAY_KEY_ID: 'rzp_test_x',
    RAZORPAY_KEY_SECRET: RZP_SECRET,
    RAZORPAY_WEBHOOK_SECRET: WEBHOOK_SECRET,
    ADMIN_EMAIL: 'owner@zc.test',
    ADMIN_PASSWORD: 'correct-horse-battery',
  });
  const db = createPool(cfg.DATABASE_URL);
  await migrate(db, fileURLToPath(new URL('../migrations', import.meta.url)));
  const sms = new CapturingSms();
  const google = new FakeGoogle();
  const razorpay = new CountingRazorpay();
  const built = await buildApp({ cfg, db, sms, google, razorpay });
  await built.services.admin.ensureOwner();
  await built.app.ready();

  const api = built.app;
  const call = async (method: string, url: string, opts: { token?: string; body?: unknown; headers?: Record<string, string>; raw?: string | Buffer } = {}) => {
    const headers: Record<string, string> = { ...(opts.headers ?? {}) };
    if (opts.token) headers.authorization = `Bearer ${opts.token}`;
    let payload: any = opts.raw;
    if (opts.body !== undefined) {
      payload = JSON.stringify(opts.body);
      headers['content-type'] = 'application/json';
    }
    const res = await api.inject({ method: method as any, url, headers, payload });
    let json: any = null;
    try {
      json = res.json();
    } catch {}
    return { status: res.statusCode, json, res };
  };

  let mobileCounter = 9000000000;
  /** Logs a brand-new user in via OTP. */
  const newUser = async (deviceId = 'device-' + randomBytes(4).toString('hex')) => {
    const mobile = String(++mobileCounter + Math.floor(Math.random() * 1000) * 1000);
    const norm = '+91' + mobile;
    const r1 = await call('POST', '/v1/auth/otp/request', { body: { mobile } });
    if (r1.status !== 200) throw new Error('otp request failed ' + JSON.stringify(r1.json));
    const r2 = await call('POST', '/v1/auth/otp/verify', { body: { mobile, code: sms.codes.get(norm), deviceId } });
    if (r2.status !== 200) throw new Error('otp verify failed ' + JSON.stringify(r2.json));
    const me = await call('GET', '/v1/me', { token: r2.json.accessToken });
    return { mobile, norm, deviceId, id: me.json.user.id as string, token: r2.json.accessToken as string, refresh: r2.json.refreshToken as string };
  };

  const adminLogin = async () => {
    const r = await call('POST', '/admin/auth/login', { body: { email: 'owner@zc.test', password: 'correct-horse-battery' } });
    if (r.status !== 200) throw new Error('admin login failed ' + JSON.stringify(r.json));
    return r.json.token as string;
  };

  /** Creates and publishes a video straight in the DB. */
  const seedItem = async (type: 'videos' | 'photos' | 'bts', o: { title?: string; paid?: boolean; price?: number; language?: string; flags?: string[]; published?: boolean; media?: boolean } = {}) => {
    const paid = o.paid ?? false;
    const price = paid ? (o.price ?? 4900) : null;
    const media = o.media === false ? null : `${type}/seed-${randomBytes(3).toString('hex')}.${type === 'photos' ? 'jpg' : 'mp4'}`;
    const flags = (o.flags ?? []).map((f) => `flag_${f} = true`).join(', ');
    let sql: string;
    if (type === 'videos') sql = `insert into videos (title, language, is_paid, price_paise, video_key, status, published_at) values ($1, $2, $3, $4, $5, $6, now()) returning id`;
    else if (type === 'bts') sql = `insert into bts (title, is_paid, price_paise, video_key, status, published_at) values ($1, $3, $4, $5, $6, now()) returning id`;
    else sql = `insert into photos (caption, is_paid, price_paise, image_key, status, published_at) values ($1, $3, $4, $5, $6, now()) returning id`;
    const params: unknown[] = [o.title ?? 'Item ' + randomBytes(2).toString('hex'), o.language ?? 'Tamil', paid, price, media, o.published === false ? 'draft' : 'published'];
    const usedParams = type === 'videos' ? params : [params[0], params[2], params[3], params[4], params[5]];
    // rebuild numbered placeholders for non-video tables
    if (type !== 'videos') sql = sql.replace('$3', '$2').replace('$4', '$3').replace('$5', '$4').replace('$6', '$5');
    const r = await db.query(sql, usedParams);
    const id = r.rows[0].id as string;
    if (flags) await db.query(`update ${type} set ${flags} where id = $1`, [id]);
    return id;
  };

  const grantPlan = (userId: string, plan: 'A' | 'B' | 'C', startOffsetDays = -1, endOffsetDays = 29) =>
    db.query(`insert into subscriptions (user_id, plan_id, starts_at, ends_at) values ($1, $2, now() + ($3 || ' days')::interval, now() + ($4 || ' days')::interval)`, [userId, plan, startOffsetDays, endOffsetDays]);

  const razorSig = (orderId: string, paymentId: string, secret = RZP_SECRET) => createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');
  const webhookSig = (body: string, secret = WEBHOOK_SECRET) => createHmac('sha256', secret).update(body).digest('hex');

  const teardown = async () => {
    await built.app.close();
    await db.end();
    rmSync(mediaDir, { recursive: true, force: true });
    const a = new pg.Client({ connectionString: `${BASE}/postgres` });
    await a.connect();
    await a.query(`drop database if exists ${name} with (force)`);
    await a.end();
  };

  return { app: api, db, cfg, sms, google, razorpay, call, newUser, adminLogin, seedItem, grantPlan, razorSig, webhookSig, teardown, services: built.services };
}
export type Ctx = Awaited<ReturnType<typeof setup>>;
