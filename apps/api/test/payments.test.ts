import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setup, type Ctx } from './helpers.js';

let t: Ctx;
beforeAll(async () => {
  t = await setup();
});
afterAll(async () => {
  await t.teardown();
});

const pay = async (u: { token: string }, planId: 'A' | 'B' | 'C') => {
  const o = await t.call('POST', '/v1/payments/plan-order', { token: u.token, body: { planId } });
  expect(o.status).toBe(200);
  const paymentId = 'pay_' + Math.random().toString(36).slice(2, 12);
  const c = await t.call('POST', '/v1/payments/confirm', { token: u.token, body: { orderId: o.json.orderId, paymentId, signature: t.razorSig(o.json.orderId, paymentId) } });
  return { order: o.json, paymentId, confirm: c };
};

describe('dev payment shortcut', () => {
  it('does not exist when Razorpay is configured (so it can never grant access in production)', async () => {
    const u = await t.newUser();
    const o = await t.call('POST', '/v1/payments/plan-order', { token: u.token, body: { planId: 'A' } });
    expect((await t.call('POST', '/v1/payments/dev-complete', { token: u.token, body: { orderId: o.json.orderId } })).status).toBe(404);
    expect((await t.call('GET', '/v1/me', { token: u.token })).json.subscription).toBeNull();
  });
});

describe('playback gate', () => {
  it('free videos play for any signed-in user; paid ones need payment', async () => {
    const u = await t.newUser();
    const free = await t.seedItem('videos');
    const paid = await t.seedItem('videos', { paid: true });
    expect((await t.call('POST', `/v1/videos/${free}/playback`, { token: u.token })).status).toBe(200);
    const denied = await t.call('POST', `/v1/videos/${paid}/playback`, { token: u.token });
    expect(denied.status).toBe(403);
    expect(denied.json.error.code).toBe('payment_required');
    expect(denied.json.error.reason).toBe('subscription_required');
    expect(JSON.stringify(denied.json)).not.toContain('/media/file');
  });

  it('needs a login at all', async () => {
    const free = await t.seedItem('videos');
    expect((await t.call('POST', `/v1/videos/${free}/playback`)).status).toBe(401);
  });

  it('drafts are invisible to customers', async () => {
    const u = await t.newUser();
    const draft = await t.seedItem('videos', { published: false });
    expect((await t.call('GET', `/v1/videos/${draft}`, { token: u.token })).status).toBe(404);
    expect((await t.call('POST', `/v1/videos/${draft}/playback`, { token: u.token })).status).toBe(404);
  });

  it('a signed link actually serves the file, with range support, and a tampered or expired link does not', async () => {
    const u = await t.newUser();
    const id = await t.seedItem('videos');
    const { json } = await t.call('POST', `/v1/videos/${id}/playback`, { token: u.token });
    const key = (await t.db.query('select video_key from videos where id = $1', [id])).rows[0].video_key as string;
    const { mkdirSync, writeFileSync } = await import('node:fs');
    const { dirname, join } = await import('node:path');
    const file = join(t.services.storage.root, key);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, Buffer.from('0123456789'));
    const path = json.url.replace('http://test.local', '');
    const full = await t.app.inject({ method: 'GET', url: path });
    expect(full.statusCode).toBe(200);
    expect(full.body).toBe('0123456789');
    const part = await t.app.inject({ method: 'GET', url: path, headers: { range: 'bytes=2-4' } });
    expect(part.statusCode).toBe(206);
    expect(part.body).toBe('234');
    expect(part.headers['content-range']).toBe('bytes 2-4/10');
    const bad = await t.app.inject({ method: 'GET', url: path.replace(/sig=[0-9a-f]+/, 'sig=' + '0'.repeat(64)) });
    expect(bad.statusCode).toBe(403);
    const expired = t.services.storage.signedUrl('GET', key, -10).url.replace('http://test.local', '');
    expect((await t.app.inject({ method: 'GET', url: expired })).statusCode).toBe(403);
    const bogusRange = await t.app.inject({ method: 'GET', url: path, headers: { range: 'bytes=50-60' } });
    expect(bogusRange.statusCode).toBe(416);
  });

  it('path traversal in a signed key is refused', async () => {
    const evil = '../../etc/passwd';
    const url = t.services.storage.signedUrl('GET', evil, 60).url.replace('http://test.local', '');
    const r = await t.app.inject({ method: 'GET', url });
    expect([403, 404]).toContain(r.statusCode);
    expect(r.body).not.toContain('root:');
  });
});

describe('plan purchase', () => {
  it('the price comes from the database, not the client', async () => {
    const u = await t.newUser();
    const o = await t.call('POST', '/v1/payments/plan-order', { token: u.token, body: { planId: 'B', amountPaise: 1 } });
    expect(o.status).toBe(200);
    expect(o.json.amountPaise).toBe(19900);
    const row = await t.db.query('select amount_paise from payments where razorpay_order_id = $1', [o.json.orderId]);
    expect(row.rows[0].amount_paise).toBe(19900);
  });

  it('a correctly signed confirmation grants the plan', async () => {
    const u = await t.newUser();
    const r = await pay(u, 'A');
    expect(r.confirm.status).toBe(200);
    const me = await t.call('GET', '/v1/me', { token: u.token });
    expect(me.json.subscription.planId).toBe('A');
  });

  it('a forged signature does not grant anything', async () => {
    const u = await t.newUser();
    const o = await t.call('POST', '/v1/payments/plan-order', { token: u.token, body: { planId: 'C' } });
    const bad = await t.call('POST', '/v1/payments/confirm', { token: u.token, body: { orderId: o.json.orderId, paymentId: 'pay_forged_1', signature: t.razorSig(o.json.orderId, 'pay_forged_1', 'wrong-secret') } });
    expect(bad.status).toBe(400);
    expect((await t.call('GET', '/v1/me', { token: u.token })).json.subscription).toBeNull();
  });

  it("cannot confirm somebody else's order", async () => {
    const a = await t.newUser();
    const b = await t.newUser();
    const o = await t.call('POST', '/v1/payments/plan-order', { token: a.token, body: { planId: 'A' } });
    const r = await t.call('POST', '/v1/payments/confirm', { token: b.token, body: { orderId: o.json.orderId, paymentId: 'pay_steal_1', signature: t.razorSig(o.json.orderId, 'pay_steal_1') } });
    expect(r.status).toBe(404);
    expect((await t.call('GET', '/v1/me', { token: b.token })).json.subscription).toBeNull();
  });

  it('confirming twice, or confirm + webhook, grants exactly one subscription', async () => {
    const u = await t.newUser();
    const r = await pay(u, 'A');
    const again = await t.call('POST', '/v1/payments/confirm', { token: u.token, body: { orderId: r.order.orderId, paymentId: r.paymentId, signature: t.razorSig(r.order.orderId, r.paymentId) } });
    expect(again.status).toBe(200);
    const body = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: r.paymentId, order_id: r.order.orderId, amount: 9900, method: 'upi' } } } });
    const wh = await t.call('POST', '/v1/payments/webhook', { raw: body, headers: { 'content-type': 'application/json', 'x-razorpay-signature': t.webhookSig(body) } });
    expect(wh.status).toBe(200);
    const n = await t.db.query('select count(*)::int as n from subscriptions where user_id = $1', [u.id]);
    expect(n.rows[0].n).toBe(1);
  });

  it('parallel confirmations still grant once', async () => {
    const u = await t.newUser();
    const o = await t.call('POST', '/v1/payments/plan-order', { token: u.token, body: { planId: 'B' } });
    const pid = 'pay_parallel_1';
    const sig = t.razorSig(o.json.orderId, pid);
    const rs = await Promise.all(Array.from({ length: 6 }, () => t.call('POST', '/v1/payments/confirm', { token: u.token, body: { orderId: o.json.orderId, paymentId: pid, signature: sig } })));
    expect(rs.every((x) => x.status === 200)).toBe(true);
    const n = await t.db.query('select count(*)::int as n from subscriptions where user_id = $1', [u.id]);
    expect(n.rows[0].n).toBe(1);
  });

  it('renewing while active stacks after the current end date', async () => {
    const u = await t.newUser();
    await pay(u, 'A');
    await pay(u, 'A');
    const subs = await t.db.query('select starts_at, ends_at from subscriptions where user_id = $1 order by starts_at', [u.id]);
    expect(subs.rowCount).toBe(2);
    expect(subs.rows[1].starts_at.getTime()).toBe(subs.rows[0].ends_at.getTime());
  });

  it('an unknown plan is rejected', async () => {
    const u = await t.newUser();
    expect((await t.call('POST', '/v1/payments/plan-order', { token: u.token, body: { planId: 'Z' } })).status).toBe(400);
  });
});

describe('webhook', () => {
  const body = (orderId: string, paymentId: string, amount: number, event = 'payment.captured') =>
    JSON.stringify({ event, payload: { payment: { entity: { id: paymentId, order_id: orderId, amount, method: 'card' } } } });

  it('rejects a missing or wrong signature', async () => {
    const u = await t.newUser();
    const o = await t.call('POST', '/v1/payments/plan-order', { token: u.token, body: { planId: 'A' } });
    const b = body(o.json.orderId, 'pay_wh_1', 9900);
    expect((await t.call('POST', '/v1/payments/webhook', { raw: b, headers: { 'content-type': 'application/json' } })).status).toBe(400);
    expect((await t.call('POST', '/v1/payments/webhook', { raw: b, headers: { 'content-type': 'application/json', 'x-razorpay-signature': t.webhookSig(b, 'nope') } })).status).toBe(400);
    expect((await t.call('GET', '/v1/me', { token: u.token })).json.subscription).toBeNull();
  });

  it('a signed capture grants access with no client involvement', async () => {
    const u = await t.newUser();
    const o = await t.call('POST', '/v1/payments/plan-order', { token: u.token, body: { planId: 'C' } });
    const b = body(o.json.orderId, 'pay_wh_2', 29900);
    const r = await t.call('POST', '/v1/payments/webhook', { raw: b, headers: { 'content-type': 'application/json', 'x-razorpay-signature': t.webhookSig(b) } });
    expect(r.status).toBe(200);
    expect((await t.call('GET', '/v1/me', { token: u.token })).json.subscription.planId).toBe('C');
    const p = await t.db.query('select method, status from payments where razorpay_order_id = $1', [o.json.orderId]);
    expect(p.rows[0]).toEqual({ method: 'card', status: 'paid' });
  });

  it('ignores a capture whose amount differs from the order', async () => {
    const u = await t.newUser();
    const o = await t.call('POST', '/v1/payments/plan-order', { token: u.token, body: { planId: 'C' } });
    const b = body(o.json.orderId, 'pay_wh_3', 100);
    await t.call('POST', '/v1/payments/webhook', { raw: b, headers: { 'content-type': 'application/json', 'x-razorpay-signature': t.webhookSig(b) } });
    expect((await t.call('GET', '/v1/me', { token: u.token })).json.subscription).toBeNull();
  });

  it('unknown orders and failure events are harmless', async () => {
    const b1 = body('order_nope', 'pay_x', 100);
    expect((await t.call('POST', '/v1/payments/webhook', { raw: b1, headers: { 'content-type': 'application/json', 'x-razorpay-signature': t.webhookSig(b1) } })).status).toBe(200);
    const u = await t.newUser();
    const o = await t.call('POST', '/v1/payments/plan-order', { token: u.token, body: { planId: 'A' } });
    const b2 = body(o.json.orderId, 'pay_f', 9900, 'payment.failed');
    await t.call('POST', '/v1/payments/webhook', { raw: b2, headers: { 'content-type': 'application/json', 'x-razorpay-signature': t.webhookSig(b2) } });
    expect((await t.db.query('select status from payments where razorpay_order_id = $1', [o.json.orderId])).rows[0].status).toBe('failed');
    // a late success after a failed attempt is still honoured
    const b3 = body(o.json.orderId, 'pay_ok', 9900);
    await t.call('POST', '/v1/payments/webhook', { raw: b3, headers: { 'content-type': 'application/json', 'x-razorpay-signature': t.webhookSig(b3) } });
    expect((await t.call('GET', '/v1/me', { token: u.token })).json.subscription.planId).toBe('A');
  });
});

describe('plan rules for paid photos and BTS', () => {
  it('Plan A watches paid videos but must buy paid photos / BTS; buying unlocks only that item', async () => {
    const u = await t.newUser();
    await pay(u, 'A');
    const pv = await t.seedItem('videos', { paid: true });
    const pp = await t.seedItem('photos', { paid: true, price: 2900 });
    const pp2 = await t.seedItem('photos', { paid: true, price: 2900 });
    const pb = await t.seedItem('bts', { paid: true, price: 3900 });

    expect((await t.call('POST', `/v1/videos/${pv}/playback`, { token: u.token })).status).toBe(200);
    const bts = await t.call('POST', `/v1/bts/${pb}/playback`, { token: u.token });
    expect(bts.status).toBe(403);
    expect(bts.json.error.reason).toBe('upgrade_or_purchase_required');

    const feed = await t.call('GET', '/v1/photos', { token: u.token });
    const item = feed.json.items.find((x: any) => x.id === pp);
    expect(item.locked).toBe(true);
    expect(item.imageUrl).toBeNull();

    // buy photo 1
    const o = await t.call('POST', '/v1/payments/item-order', { token: u.token, body: { type: 'photo', itemId: pp } });
    expect(o.status).toBe(200);
    expect(o.json.amountPaise).toBe(2900);
    const c = await t.call('POST', '/v1/payments/confirm', { token: u.token, body: { orderId: o.json.orderId, paymentId: 'pay_item_1', signature: t.razorSig(o.json.orderId, 'pay_item_1') } });
    expect(c.status).toBe(200);

    const feed2 = await t.call('GET', '/v1/photos', { token: u.token });
    expect(feed2.json.items.find((x: any) => x.id === pp).locked).toBe(false);
    expect(feed2.json.items.find((x: any) => x.id === pp).imageUrl).toContain('/media/file');
    expect(feed2.json.items.find((x: any) => x.id === pp2).locked).toBe(true);

    // owning it twice is refused
    expect((await t.call('POST', '/v1/payments/item-order', { token: u.token, body: { type: 'photo', itemId: pp } })).status).toBe(409);
  });

  it('Plan B unlocks photos, Plan C unlocks BTS', async () => {
    const b = await t.newUser();
    await pay(b, 'B');
    const photo = await t.seedItem('photos', { paid: true });
    const bts = await t.seedItem('bts', { paid: true });
    const feed = await t.call('GET', '/v1/photos', { token: b.token });
    expect(feed.json.items.find((x: any) => x.id === photo).locked).toBe(false);
    expect((await t.call('POST', `/v1/bts/${bts}/playback`, { token: b.token })).status).toBe(403);

    const c = await t.newUser();
    await pay(c, 'C');
    expect((await t.call('POST', `/v1/bts/${bts}/playback`, { token: c.token })).status).toBe(200);
  });

  it('an expired subscription locks paid content again', async () => {
    const u = await t.newUser();
    await t.grantPlan(u.id, 'C', -40, -10);
    const v = await t.seedItem('videos', { paid: true });
    expect((await t.call('POST', `/v1/videos/${v}/playback`, { token: u.token })).status).toBe(403);
    expect((await t.call('GET', '/v1/me', { token: u.token })).json.subscription).toBeNull();
  });

  it('a subscription that has not started yet does not unlock content', async () => {
    const u = await t.newUser();
    await t.grantPlan(u.id, 'C', 5, 35);
    const v = await t.seedItem('videos', { paid: true });
    expect((await t.call('POST', `/v1/videos/${v}/playback`, { token: u.token })).status).toBe(403);
  });

  it('free items cannot be ordered and unpublished ones are not found', async () => {
    const u = await t.newUser();
    const free = await t.seedItem('photos');
    expect((await t.call('POST', '/v1/payments/item-order', { token: u.token, body: { type: 'photo', itemId: free } })).status).toBe(400);
    const draft = await t.seedItem('photos', { paid: true, published: false });
    expect((await t.call('POST', '/v1/payments/item-order', { token: u.token, body: { type: 'photo', itemId: draft } })).status).toBe(404);
  });

  it('commenting on a locked paid photo is refused', async () => {
    const u = await t.newUser();
    const p = await t.seedItem('photos', { paid: true });
    const r = await t.call('POST', `/v1/photos/${p}/comments`, { token: u.token, body: { body: 'hi' } });
    expect(r.status).toBe(403);
  });
});
