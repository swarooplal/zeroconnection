import { createReadStream, createWriteStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname } from 'node:path';
import { pipeline } from 'node:stream/promises';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { ZodError, z } from 'zod';
import type { Config } from './config.js';
import type { Db } from './db.js';
import type { ItemType } from './domain/entitlement.js';
import { AppError, badRequest, forbidden, notFound, unauthorized } from './lib/errors.js';
import { verifyAdminToken, verifyUserToken } from './lib/tokens.js';
import { AdminService } from './services/admin.js';
import { AuthService } from './services/auth.js';
import { ContentService } from './services/content.js';
import { PaymentService } from './services/payments.js';
import type { GoogleVerifier } from './services/google.js';
import type { RazorpayClient } from './services/razorpay.js';
import type { SmsProvider } from './services/sms.js';
import { Storage } from './services/storage.js';

export interface Deps {
  cfg: Config;
  db: Db;
  sms: SmsProvider;
  google: GoogleVerifier;
  razorpay: RazorpayClient;
}

declare module 'fastify' {
  interface FastifyRequest {
    user?: { id: string; sessionId: string };
    admin?: { id: string; role: string };
    rawBody?: Buffer;
  }
}

const uuid = z.string().uuid();
const device = z.object({ deviceId: z.string().min(8).max(200), deviceName: z.string().max(100).optional() });
const itemType = z.enum(['video', 'photo', 'bts']);
const price = z.number().int().min(100).max(10_000_000); // 1 rupee to 1,00,000 rupees, in paise
const date = z.coerce.date();

export async function buildApp(deps: Deps): Promise<{ app: FastifyInstance; services: { auth: AuthService; admin: AdminService; payments: PaymentService; content: ContentService; storage: Storage } }> {
  const { cfg, db } = deps;
  const app = Fastify({ logger: cfg.NODE_ENV === 'development', bodyLimit: 1_000_000, trustProxy: cfg.NODE_ENV === 'production' });

  const storage = new Storage(cfg);
  const auth = new AuthService(db, cfg, deps.sms, deps.google);
  const content = new ContentService(db, storage);
  const payments = new PaymentService(db, cfg, deps.razorpay);
  const admin = new AdminService(db, cfg, auth, storage);

  // Media (images/video) is loaded by the web apps from another origin, so it must be cross-origin readable.
  await app.register(helmet, { crossOriginResourcePolicy: { policy: 'cross-origin' } });
  await app.register(cors, {
    origin: cfg.CORS_ORIGINS ? cfg.CORS_ORIGINS.split(',').map((s) => s.trim()) : false,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['authorization', 'content-type', 'range'],
    exposedHeaders: ['content-range', 'accept-ranges', 'content-length'],
  });
  if (cfg.NODE_ENV !== 'test') await app.register(rateLimit, { max: 300, timeWindow: '1 minute' });

  // Keep the raw body for webhook signature checks; parse JSON ourselves.
  app.addContentTypeParser('application/json', { parseAs: 'buffer' }, (req, body: Buffer, done) => {
    req.rawBody = body;
    if (!body.length) return done(null, {});
    try {
      done(null, JSON.parse(body.toString('utf8')));
    } catch {
      done(badRequest('invalid_json'), undefined);
    }
  });
  // Raw binary uploads (media PUT).
  app.addContentTypeParser(['video/mp4', 'image/jpeg', 'image/png', 'image/webp', 'application/octet-stream'], (_req, payload, done) => done(null, payload));

  app.setErrorHandler((err: any, req, reply) => {
    if (err instanceof AppError) return reply.status(err.status).send({ error: { code: err.code, message: err.message, ...err.extra } });
    if (err instanceof ZodError) return reply.status(400).send({ error: { code: 'validation_error', message: 'Invalid input', issues: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) } });
    if (err.statusCode && err.statusCode < 500) return reply.status(err.statusCode).send({ error: { code: err.code ?? 'bad_request', message: err.message } });
    req.log.error(err);
    return reply.status(500).send({ error: { code: 'internal_error', message: 'Something went wrong' } });
  });
  app.setNotFoundHandler((_req, reply) => reply.status(404).send({ error: { code: 'not_found', message: 'Route not found' } }));

  const bearer = (req: FastifyRequest) => {
    const h = req.headers.authorization;
    if (!h?.startsWith('Bearer ')) throw unauthorized('missing_token');
    return h.slice(7);
  };

  const userAuth = async (req: FastifyRequest) => {
    let claims;
    try {
      claims = await verifyUserToken(cfg, bearer(req));
    } catch (e) {
      if (e instanceof AppError) throw e;
      throw unauthorized('invalid_token', 'Session expired');
    }
    await auth.checkSession(claims.userId, claims.sessionId);
    req.user = { id: claims.userId, sessionId: claims.sessionId };
  };

  const adminAuth = (...roles: string[]) => async (req: FastifyRequest) => {
    let claims;
    try {
      claims = await verifyAdminToken(cfg, bearer(req));
    } catch (e) {
      if (e instanceof AppError) throw e;
      throw unauthorized('invalid_token');
    }
    const r = await db.query('select role, disabled from admins where id = $1', [claims.adminId]);
    const a = r.rows[0];
    if (!a || a.disabled) throw unauthorized('invalid_token');
    if (roles.length && !roles.includes(a.role)) throw forbidden('insufficient_role');
    req.admin = { id: claims.adminId, role: a.role };
  };

  app.get('/health', async () => ({ ok: true }));

  // ================= customer: auth =================
  app.post('/v1/auth/otp/request', async (req) => {
    const b = z.object({ mobile: z.string().min(1).max(20) }).parse(req.body);
    return auth.requestOtp(b.mobile);
  });
  app.post('/v1/auth/otp/verify', async (req) => {
    const b = z.object({ mobile: z.string().min(1).max(20), code: z.string().regex(/^\d{6}$/) }).merge(device).parse(req.body);
    return auth.verifyOtp(b.mobile, b.code, b);
  });
  app.post('/v1/auth/google', async (req) => {
    const b = z.object({ idToken: z.string().min(20) }).merge(device).parse(req.body);
    return auth.googleLogin(b.idToken, b);
  });
  app.post('/v1/auth/refresh', async (req) => {
    const b = z.object({ refreshToken: z.string().min(40), deviceId: z.string().min(8).max(200) }).parse(req.body);
    return auth.refresh(b.refreshToken, b.deviceId);
  });
  app.post('/v1/auth/logout', { preHandler: userAuth }, async (req) => {
    await auth.logout(req.user!.sessionId);
    return { ok: true };
  });

  // ================= customer: profile / subscription =================
  app.get('/v1/me', { preHandler: userAuth }, async (req) => {
    const u = await db.query('select id, mobile, email, name, language, avatar_url from users where id = $1', [req.user!.id]);
    const { getActivePlan } = await import('./services/access.js');
    const plan = await getActivePlan(db, req.user!.id);
    return { user: u.rows[0], subscription: plan ? { planId: plan.id, planName: plan.name, endsAt: plan.endsAt } : null };
  });
  app.patch('/v1/me', { preHandler: userAuth }, async (req) => {
    const b = z.object({ name: z.string().trim().min(1).max(80).optional(), language: z.enum(['English', 'Tamil', 'Malayalam', 'Hindi']).optional() }).parse(req.body);
    await db.query('update users set name = coalesce($2, name), language = coalesce($3, language), updated_at = now() where id = $1', [req.user!.id, b.name ?? null, b.language ?? null]);
    return { ok: true };
  });
  app.delete('/v1/me', { preHandler: userAuth }, async (req) => {
    // Soft delete: free the identifiers so the person can sign up again, keep payment history.
    await db.query(`update users set status = 'deleted', mobile = null, email = null, google_sub = null, name = '', updated_at = now() where id = $1`, [req.user!.id]);
    await auth.revokeAllForUser(req.user!.id, 'deleted');
    return { ok: true };
  });
  app.get('/v1/plans', { preHandler: userAuth }, async () => {
    const r = await db.query('select id, name, price_paise, validity_days, includes_videos, includes_photos, includes_bts from plans where active order by id');
    return { items: r.rows };
  });
  app.get('/v1/me/payments', { preHandler: userAuth }, async (req) => {
    const r = await db.query(`select id, amount_paise, purpose, plan_id, item_type, status, created_at, paid_at from payments where user_id = $1 and status = 'paid' order by paid_at desc limit 50`, [req.user!.id]);
    return { items: r.rows };
  });

  // ================= customer: content =================
  app.get('/v1/home', { preHandler: userAuth }, async (req) => content.home(req.user!.id));
  app.get('/v1/videos/:id', { preHandler: userAuth }, async (req) => content.videoDetail(req.user!.id, uuid.parse((req.params as any).id)));
  app.post('/v1/videos/:id/playback', { preHandler: userAuth }, async (req) => content.playback(req.user!.id, 'video', uuid.parse((req.params as any).id)));
  app.post('/v1/bts/:id/playback', { preHandler: userAuth }, async (req) => content.playback(req.user!.id, 'bts', uuid.parse((req.params as any).id)));
  app.get('/v1/bts/:id', { preHandler: userAuth }, async (req) => content.videoDetail(req.user!.id, uuid.parse((req.params as any).id), 'bts'));
  app.get('/v1/bts/home', { preHandler: userAuth }, async (req) => content.btsHome(req.user!.id));
  app.get('/v1/photos/home', { preHandler: userAuth }, async (req) => content.photosHome(req.user!.id));
  app.get('/v1/photos', { preHandler: userAuth }, async (req) => {
    const q = z.object({ tab: z.enum(['latest', 'trending', 'hot']).default('latest'), page: z.coerce.number().int().min(1).max(1000).default(1) }).parse(req.query);
    return content.photos(req.user!.id, q.tab, q.page);
  });
  app.get('/v1/bts', { preHandler: userAuth }, async (req) => {
    const q = z.object({ tab: z.enum(['latest', 'trending', 'hot']).default('latest') }).parse(req.query);
    return content.bts(req.user!.id, q.tab);
  });
  app.put('/v1/:type/:id/like', { preHandler: userAuth }, async (req) => {
    const p = z.object({ type: itemType, id: uuid }).parse(req.params);
    return content.setLike(req.user!.id, p.type, p.id, true);
  });
  app.delete('/v1/:type/:id/like', { preHandler: userAuth }, async (req) => {
    const p = z.object({ type: itemType, id: uuid }).parse(req.params);
    return content.setLike(req.user!.id, p.type, p.id, false);
  });
  app.put('/v1/:type/:id/my-list', { preHandler: userAuth }, async (req) => {
    const p = z.object({ type: itemType, id: uuid }).parse(req.params);
    return content.setMyList(req.user!.id, p.type, p.id, true);
  });
  app.delete('/v1/:type/:id/my-list', { preHandler: userAuth }, async (req) => {
    const p = z.object({ type: itemType, id: uuid }).parse(req.params);
    return content.setMyList(req.user!.id, p.type, p.id, false);
  });
  app.get('/v1/me/my-list', { preHandler: userAuth }, async (req) => content.myList(req.user!.id));
  app.get('/v1/me/likes', { preHandler: userAuth }, async (req) => content.likedItems(req.user!.id));
  app.put('/v1/:type/:id/progress', { preHandler: userAuth }, async (req) => {
    const p = z.object({ type: z.enum(['video', 'bts']), id: uuid }).parse(req.params);
    const b = z.object({ positionSec: z.number().int().min(0), durationSec: z.number().int().min(0) }).parse(req.body);
    await content.saveProgress(req.user!.id, p.type, p.id, b.positionSec, b.durationSec);
    return { ok: true };
  });
  app.get('/v1/photos/:id/comments', { preHandler: userAuth }, async (req) => content.listComments(uuid.parse((req.params as any).id)));
  app.post('/v1/photos/:id/comments', { preHandler: userAuth }, async (req) => {
    const b = z.object({ body: z.string().trim().min(1).max(1000) }).parse(req.body);
    return content.addComment(req.user!.id, uuid.parse((req.params as any).id), b.body);
  });
  app.delete('/v1/comments/:id', { preHandler: userAuth }, async (req) => {
    await content.deleteOwnComment(req.user!.id, uuid.parse((req.params as any).id));
    return { ok: true };
  });

  // ================= customer: payments =================
  app.post('/v1/payments/plan-order', { preHandler: userAuth }, async (req) => {
    const b = z.object({ planId: z.enum(['A', 'B', 'C']) }).parse(req.body);
    return payments.createPlanOrder(req.user!.id, b.planId);
  });
  app.post('/v1/payments/item-order', { preHandler: userAuth }, async (req) => {
    const b = z.object({ type: itemType, itemId: uuid }).parse(req.body);
    return payments.createItemOrder(req.user!.id, b.type, b.itemId);
  });
  app.post('/v1/payments/confirm', { preHandler: userAuth }, async (req) => {
    const b = z.object({ orderId: z.string().min(5), paymentId: z.string().min(5), signature: z.string().min(10) }).parse(req.body);
    return payments.confirmCheckout(req.user!.id, b.orderId, b.paymentId, b.signature);
  });

  if (cfg.NODE_ENV !== 'production' && !cfg.RAZORPAY_KEY_SECRET) {
    // Lets you test the whole buy flow locally before you have Razorpay test keys. Never registered in production.
    app.post('/v1/payments/dev-complete', { preHandler: userAuth }, async (req) => {
      const b = z.object({ orderId: z.string().min(5) }).parse(req.body);
      return payments.devComplete(req.user!.id, b.orderId);
    });
  }

  // Razorpay -> server. Only a correctly signed webhook (or a signed checkout confirmation) can grant access.
  app.post('/v1/payments/webhook', async (req, reply) => {
    const sig = req.headers['x-razorpay-signature'];
    if (typeof sig !== 'string' || !req.rawBody || !payments.verifyWebhookSignature(req.rawBody, sig)) return reply.status(400).send({ error: { code: 'bad_signature' } });
    const ev = z.object({ event: z.string(), payload: z.any() }).parse(req.body);
    if (ev.event === 'payment.captured' || ev.event === 'order.paid') {
      const pay = ev.payload?.payment?.entity;
      const orderId: string | undefined = pay?.order_id ?? ev.payload?.order?.entity?.id;
      if (orderId && pay?.id) {
        const rec = await payments.statusFor(orderId);
        if (rec) {
          const row = await db.query('select amount_paise from payments where razorpay_order_id = $1', [orderId]);
          if (row.rows[0] && Number(pay.amount) === row.rows[0].amount_paise) await payments.markPaid(orderId, pay.id, pay.method ?? null);
        }
      }
    } else if (ev.event === 'payment.failed') {
      const orderId: string | undefined = ev.payload?.payment?.entity?.order_id;
      if (orderId) await payments.markFailed(orderId);
    }
    return { ok: true };
  });

  // ================= media (signed URLs only) =================
  app.get('/media/file', async (req, reply) => {
    const q = z.object({ key: z.string(), exp: z.coerce.number(), sig: z.string() }).parse(req.query);
    if (!storage.verify('GET', q.key, q.exp, q.sig)) throw forbidden('invalid_link', 'Link expired or invalid');
    const path = storage.pathFor(q.key);
    if (!path || !existsSync(path)) throw notFound();
    const size = statSync(path).size;
    const type = q.key.endsWith('.mp4') ? 'video/mp4' : q.key.endsWith('.png') ? 'image/png' : q.key.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
    const range = req.headers.range;
    reply.header('accept-ranges', 'bytes').header('content-type', type).header('cache-control', 'private, max-age=300');
    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!m || (!m[1] && !m[2])) return reply.status(416).header('content-range', `bytes */${size}`).send();
      let start = m[1] ? Number(m[1]) : size - Number(m[2]);
      let end = m[1] && m[2] ? Number(m[2]) : size - 1;
      if (start < 0) start = 0;
      if (end >= size) end = size - 1;
      if (start > end || start >= size) return reply.status(416).header('content-range', `bytes */${size}`).send();
      return reply.status(206).header('content-range', `bytes ${start}-${end}/${size}`).header('content-length', end - start + 1).send(createReadStream(path, { start, end }));
    }
    return reply.header('content-length', size).send(createReadStream(path));
  });

  const MAX_UPLOAD = 2 * 1024 * 1024 * 1024;
  app.put('/media/upload', { bodyLimit: MAX_UPLOAD }, async (req, reply) => {
    const q = z.object({ key: z.string(), exp: z.coerce.number(), sig: z.string() }).parse(req.query);
    if (!storage.verify('PUT', q.key, q.exp, q.sig)) throw forbidden('invalid_link', 'Link expired or invalid');
    const path = storage.pathFor(q.key);
    if (!path) throw badRequest('invalid_key');
    mkdirSync(dirname(path), { recursive: true });
    await pipeline(req.body as NodeJS.ReadableStream, createWriteStream(path));
    return reply.status(201).send({ ok: true, bytes: statSync(path).size });
  });

  // ================= admin =================
  app.post('/admin/auth/login', async (req) => {
    const b = z.object({ email: z.string().email(), password: z.string().min(1).max(200) }).parse(req.body);
    return admin.login(b.email, b.password);
  });
  const anyAdmin = adminAuth();
  const editor = adminAuth('owner', 'editor');
  const owner = adminAuth('owner');

  app.get('/admin/dashboard', { preHandler: anyAdmin }, async () => admin.dashboard());
  app.get('/admin/users', { preHandler: anyAdmin }, async (req) => {
    const q = z.object({ search: z.string().max(100).default(''), page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(5).max(100).default(25), filter: z.enum(['all', 'active', 'expired', 'blocked']).default('all') }).parse(req.query);
    return admin.listUsers(q.search, q.page, q.filter, q.limit);
  });
  app.post('/admin/users', { preHandler: adminAuth('owner', 'support') }, async (req) => {
    const b = z.object({
      name: z.string().trim().min(1).max(80),
      mobile: z.string().trim().max(20).optional(),
      email: z.string().trim().email().max(200).optional(),
      planId: z.enum(['A', 'B', 'C']).optional(),
      startsAt: date.optional(),
      endsAt: date.optional(),
    }).parse(req.body);
    return admin.createUser(req.admin!.id, b);
  });
  app.get('/admin/users/:id', { preHandler: anyAdmin }, async (req) => admin.getUser(uuid.parse((req.params as any).id)));
  app.patch('/admin/users/:id', { preHandler: adminAuth('owner', 'support') }, async (req) => {
    const b = z.object({ name: z.string().trim().min(1).max(80).optional(), status: z.enum(['active', 'blocked']).optional() }).parse(req.body);
    await admin.updateUser(req.admin!.id, uuid.parse((req.params as any).id), b);
    return { ok: true };
  });
  app.post('/admin/users/:id/subscriptions', { preHandler: adminAuth('owner', 'support') }, async (req) => {
    const b = z.object({ planId: z.enum(['A', 'B', 'C']), startsAt: date, endsAt: date }).parse(req.body);
    return admin.grantSubscription(req.admin!.id, uuid.parse((req.params as any).id), b.planId, b.startsAt, b.endsAt);
  });
  app.patch('/admin/subscriptions/:id', { preHandler: adminAuth('owner', 'support') }, async (req) => {
    const b = z.object({ startsAt: date, endsAt: date }).parse(req.body);
    await admin.updateSubscriptionDates(req.admin!.id, uuid.parse((req.params as any).id), b.startsAt, b.endsAt);
    return { ok: true };
  });

  const contentBody = (t: ItemType) => {
    const base = { description: z.string().max(5000).optional(), is_paid: z.boolean().optional(), price_paise: price.nullable().optional() };
    const flags = { flag_trending: z.boolean().optional(), flag_latest: z.boolean().optional(), flag_hot: z.boolean().optional() };
    if (t === 'video') return z.object({ ...base, ...flags, title: z.string().trim().min(1).max(200), language: z.enum(['Tamil', 'Malayalam', 'Hindi']), category: z.string().max(80).optional(), duration_sec: z.number().int().min(0).optional(), flag_main: z.boolean().optional() });
    if (t === 'bts') return z.object({ ...base, ...flags, title: z.string().trim().min(1).max(200), duration_sec: z.number().int().min(0).optional(), top_rank: z.number().int().min(1).max(10).nullable().optional() });
    return z.object({ ...base, ...flags, caption: z.string().trim().min(1).max(300), posted_as: z.string().max(80).optional(), comments_enabled: z.boolean().optional(), top_rank: z.number().int().min(1).max(10).nullable().optional() });
  };
  const checkPaid = (b: Record<string, unknown>) => {
    if (b.is_paid === true && !b.price_paise) throw badRequest('invalid_price', 'A paid item needs a price');
    if (b.is_paid === false) b.price_paise = null;
  };
  for (const [seg, type] of [['videos', 'video'], ['photos', 'photo'], ['bts', 'bts']] as const) {
    app.get(`/admin/${seg}`, { preHandler: anyAdmin }, async (req) => {
      const q = z.object({ filter: z.string().optional(), page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(5).max(100).default(25) }).parse(req.query);
      return admin.listContent(type, q.filter, q.page, q.limit);
    });
    app.get(`/admin/${seg}/:id`, { preHandler: anyAdmin }, async (req) => admin.getContent(type, uuid.parse((req.params as any).id)));
    app.post(`/admin/${seg}`, { preHandler: editor }, async (req) => {
      const b = contentBody(type).parse(req.body) as Record<string, unknown>;
      checkPaid(b);
      return admin.createContent(req.admin!.id, type, b);
    });
    app.patch(`/admin/${seg}/:id`, { preHandler: editor }, async (req) => {
      const b = (contentBody(type) as z.ZodObject<any>).partial().parse(req.body) as Record<string, unknown>;
      checkPaid(b);
      await admin.updateContent(req.admin!.id, type, uuid.parse((req.params as any).id), b);
      return { ok: true };
    });
    app.post(`/admin/${seg}/:id/upload-url`, { preHandler: editor }, async (req) => {
      const b = z.object({ kind: z.enum(['video', 'thumb', 'image', 'preview']), ext: z.string().min(2).max(5) }).parse(req.body);
      return admin.uploadSlot(req.admin!.id, type, uuid.parse((req.params as any).id), b.kind, b.ext);
    });
    app.post(`/admin/${seg}/:id/publish`, { preHandler: editor }, async (req) => {
      const b = z.object({ published: z.boolean() }).parse(req.body);
      await admin.setPublished(req.admin!.id, type, uuid.parse((req.params as any).id), b.published);
      return { ok: true };
    });
    app.delete(`/admin/${seg}/:id`, { preHandler: editor }, async (req) => {
      await admin.deleteContent(req.admin!.id, type, uuid.parse((req.params as any).id));
      return { ok: true };
    });
  }
  app.get('/admin/photos/:id/engagement', { preHandler: anyAdmin }, async (req) => admin.photoEngagement(uuid.parse((req.params as any).id)));
  app.delete('/admin/comments/:id', { preHandler: adminAuth('owner', 'editor', 'support') }, async (req) => {
    await admin.deleteComment(req.admin!.id, uuid.parse((req.params as any).id));
    return { ok: true };
  });
  app.get('/admin/plans', { preHandler: anyAdmin }, async () => ({ items: (await db.query('select * from plans order by id')).rows }));
  app.patch('/admin/plans/:id', { preHandler: owner }, async (req) => {
    const b = z.object({ name: z.string().trim().min(1).max(40).optional(), pricePaise: z.number().int().min(100).max(10_000_000).optional(), validityDays: z.number().int().min(1).max(3650).optional(), active: z.boolean().optional() }).parse(req.body);
    await admin.updatePlan(req.admin!.id, z.enum(['A', 'B', 'C']).parse((req.params as any).id), b);
    return { ok: true };
  });
  app.get('/admin/payments', { preHandler: anyAdmin }, async (req) => {
    const q = z.object({ page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(5).max(100).default(25) }).parse(req.query);
    return admin.listPayments(q.page, q.limit);
  });

  return { app, services: { auth, admin, payments, content, storage } };
}

export type { FastifyReply };
