import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setup, type Ctx } from './helpers.js';
import bcrypt from 'bcryptjs';

let t: Ctx;
let admin: string;
beforeAll(async () => {
  t = await setup();
  admin = await t.adminLogin();
});
afterAll(async () => {
  await t.teardown();
});

describe('admin login', () => {
  it('rejects wrong credentials with one generic message, and locks after 5 failures', async () => {
    const nobody = await t.call('POST', '/admin/auth/login', { body: { email: 'nobody@zc.test', password: 'whatever-long-1' } });
    const wrong = await t.call('POST', '/admin/auth/login', { body: { email: 'owner@zc.test', password: 'wrong-password-1' } });
    expect(nobody.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(nobody.json.error.message).toBe(wrong.json.error.message);

    const hash = await bcrypt.hash('another-long-password', 4);
    await t.db.query(`insert into admins (email, password_hash, role) values ('lock@zc.test', $1, 'editor')`, [hash]);
    for (let i = 0; i < 5; i++) expect((await t.call('POST', '/admin/auth/login', { body: { email: 'lock@zc.test', password: 'bad-password-xx' } })).status).toBe(401);
    const locked = await t.call('POST', '/admin/auth/login', { body: { email: 'lock@zc.test', password: 'another-long-password' } });
    expect(locked.status).toBe(403);
    expect(locked.json.error.code).toBe('admin_locked');
  });

  it('protects every admin route', async () => {
    for (const [m, u] of [['GET', '/admin/dashboard'], ['GET', '/admin/users'], ['GET', '/admin/videos'], ['POST', '/admin/videos'], ['GET', '/admin/payments'], ['PATCH', '/admin/plans/A']] as const) {
      expect((await t.call(m, u)).status).toBe(401);
    }
  });

  it('roles are enforced: support cannot edit content or plans, editor cannot touch plans', async () => {
    const hash = await bcrypt.hash('role-test-password', 4);
    await t.db.query(`insert into admins (email, password_hash, role) values ('support@zc.test', $1, 'support'), ('editor@zc.test', $1, 'editor')`, [hash]);
    const login = async (email: string) => (await t.call('POST', '/admin/auth/login', { body: { email, password: 'role-test-password' } })).json.token as string;
    const support = await login('support@zc.test');
    const editor = await login('editor@zc.test');
    const video = { title: 'T', language: 'Tamil' };
    expect((await t.call('POST', '/admin/videos', { token: support, body: video })).status).toBe(403);
    expect((await t.call('POST', '/admin/videos', { token: editor, body: video })).status).toBe(200);
    expect((await t.call('PATCH', '/admin/plans/A', { token: editor, body: { pricePaise: 5000 } })).status).toBe(403);
    expect((await t.call('GET', '/admin/dashboard', { token: support })).status).toBe(200);
    const u = await t.newUser();
    expect((await t.call('PATCH', `/admin/users/${u.id}`, { token: editor, body: { status: 'blocked' } })).status).toBe(403);
    expect((await t.call('PATCH', `/admin/users/${u.id}`, { token: support, body: { name: 'X' } })).status).toBe(200);
  });
});

describe('video management', () => {
  it('create, upload, publish, then customers see it in the right rows', async () => {
    const c = await t.call('POST', '/admin/videos', { token: admin, body: { title: 'Row Test', language: 'Malayalam', description: 'd', flag_trending: true, flag_hot: true, flag_main: true } });
    expect(c.status).toBe(200);
    const id = c.json.id;

    // cannot publish without a file
    const noFile = await t.call('POST', `/admin/videos/${id}/publish`, { token: admin, body: { published: true } });
    expect(noFile.status).toBe(400);
    expect(noFile.json.error.code).toBe('media_required');

    // wrong file type
    expect((await t.call('POST', `/admin/videos/${id}/upload-url`, { token: admin, body: { kind: 'video', ext: 'exe' } })).status).toBe(400);
    expect((await t.call('POST', `/admin/videos/${id}/upload-url`, { token: admin, body: { kind: 'image', ext: 'png' } })).status).toBe(400);

    // upload for real through the signed URL
    const slot = await t.call('POST', `/admin/videos/${id}/upload-url`, { token: admin, body: { kind: 'video', ext: 'mp4' } });
    expect(slot.status).toBe(200);
    const put = await t.app.inject({ method: 'PUT', url: slot.json.url.replace('http://test.local', ''), headers: { 'content-type': 'video/mp4' }, payload: Buffer.from('fake-mp4-bytes') });
    expect(put.statusCode).toBe(201);
    const badPut = await t.app.inject({ method: 'PUT', url: slot.json.url.replace('http://test.local', '').replace(/sig=[0-9a-f]+/, 'sig=' + '1'.repeat(64)), headers: { 'content-type': 'video/mp4' }, payload: Buffer.from('x') });
    expect(badPut.statusCode).toBe(403);

    expect((await t.call('POST', `/admin/videos/${id}/publish`, { token: admin, body: { published: true } })).status).toBe(200);

    const u = await t.newUser();
    const home = await t.call('GET', '/v1/home', { token: u.token });
    expect(home.status).toBe(200);
    const keys = home.json.sections.map((s: any) => s.key);
    for (const k of ['latest_watch', 'trending', 'hot', 'lang_malayalam']) expect(keys).toContain(k);
    expect(keys).not.toContain('lang_tamil_does_not_exist');
    const row = home.json.sections.find((s: any) => s.key === 'trending');
    expect(row.items.some((i: any) => i.id === id)).toBe(true);

    // unpublish hides it everywhere
    await t.call('POST', `/admin/videos/${id}/publish`, { token: admin, body: { published: false } });
    const home2 = await t.call('GET', '/v1/home', { token: u.token });
    expect(JSON.stringify(home2.json)).not.toContain(id);
  });

  it('a paid video needs a price, and going free clears the price', async () => {
    const bad = await t.call('POST', '/admin/videos', { token: admin, body: { title: 'P', language: 'Hindi', is_paid: true } });
    expect(bad.status).toBe(400);
    expect(bad.json.error.code).toBe('invalid_price');
    const ok = await t.call('POST', '/admin/videos', { token: admin, body: { title: 'P', language: 'Hindi', is_paid: true, price_paise: 4900 } });
    expect(ok.status).toBe(200);
    expect((await t.call('PATCH', `/admin/videos/${ok.json.id}`, { token: admin, body: { is_paid: false } })).status).toBe(200);
    const row = await t.db.query('select is_paid, price_paise from videos where id = $1', [ok.json.id]);
    expect(row.rows[0]).toEqual({ is_paid: false, price_paise: null });
    // price edit to paid without price in an update is also rejected
    expect((await t.call('PATCH', `/admin/videos/${ok.json.id}`, { token: admin, body: { is_paid: true } })).status).toBe(400);
  });

  it('validates input: language, negative or absurd price, missing title', async () => {
    expect((await t.call('POST', '/admin/videos', { token: admin, body: { title: 'x', language: 'French' } })).status).toBe(400);
    expect((await t.call('POST', '/admin/videos', { token: admin, body: { title: '', language: 'Tamil' } })).status).toBe(400);
    expect((await t.call('POST', '/admin/videos', { token: admin, body: { title: 'x', language: 'Tamil', is_paid: true, price_paise: -5 } })).status).toBe(400);
    expect((await t.call('POST', '/admin/videos', { token: admin, body: { title: 'x', language: 'Tamil', is_paid: true, price_paise: 99999999999 } })).status).toBe(400);
    expect((await t.call('PATCH', '/admin/videos/not-a-uuid', { token: admin, body: { title: 'x' } })).status).toBe(400);
    expect((await t.call('PATCH', '/admin/videos/00000000-0000-4000-8000-000000000000', { token: admin, body: { title: 'x' } })).status).toBe(404);
  });

  it('deleting content also clears likes, list entries and progress', async () => {
    const v = await t.seedItem('videos');
    const u = await t.newUser();
    await t.call('PUT', `/v1/video/${v}/like`, { token: u.token });
    await t.call('PUT', `/v1/video/${v}/my-list`, { token: u.token });
    await t.call('PUT', `/v1/video/${v}/progress`, { token: u.token, body: { positionSec: 10, durationSec: 100 } });
    expect((await t.call('DELETE', `/admin/videos/${v}`, { token: admin })).status).toBe(200);
    for (const tbl of ['likes', 'my_list', 'watch_progress']) {
      expect((await t.db.query(`select count(*)::int as n from ${tbl} where item_id = $1`, [v])).rows[0].n).toBe(0);
    }
    expect((await t.call('GET', `/v1/videos/${v}`, { token: u.token })).status).toBe(404);
  });

  it('lists with filters', async () => {
    await t.seedItem('videos', { paid: true, title: 'FilterPaid' });
    await t.seedItem('videos', { published: false, title: 'FilterDraft', media: false });
    const paid = await t.call('GET', '/admin/videos?filter=paid', { token: admin });
    expect(paid.json.items.every((x: any) => x.is_paid)).toBe(true);
    const drafts = await t.call('GET', '/admin/videos?filter=draft', { token: admin });
    expect(drafts.json.items.every((x: any) => x.status === 'draft')).toBe(true);
  });
});

describe('engagement', () => {
  it('like and my list are idempotent and counted once per user', async () => {
    const v = await t.seedItem('videos');
    const a = await t.newUser();
    const b = await t.newUser();
    await t.call('PUT', `/v1/video/${v}/like`, { token: a.token });
    await t.call('PUT', `/v1/video/${v}/like`, { token: a.token });
    const r = await t.call('PUT', `/v1/video/${v}/like`, { token: b.token });
    expect(r.json.likes).toBe(2);
    const un = await t.call('DELETE', `/v1/video/${v}/like`, { token: a.token });
    expect(un.json.likes).toBe(1);
    const d = await t.call('GET', `/v1/videos/${v}`, { token: b.token });
    expect(d.json.liked).toBe(true);
    expect(d.json.likes).toBe(1);

    await t.call('PUT', `/v1/video/${v}/my-list`, { token: a.token });
    expect((await t.call('GET', '/v1/me/my-list', { token: a.token })).json.items.map((x: any) => x.id)).toContain(v);
    expect((await t.call('GET', '/v1/me/likes', { token: a.token })).json.items.map((x: any) => x.id)).not.toContain(v);
    expect((await t.call('GET', '/v1/me/likes', { token: b.token })).json.items.map((x: any) => x.id)).toContain(v);
  });

  it('continue watching shows partly watched videos only, and hides finished ones', async () => {
    const u = await t.newUser();
    const half = await t.seedItem('videos');
    const done = await t.seedItem('videos');
    await t.call('PUT', `/v1/video/${half}/progress`, { token: u.token, body: { positionSec: 50, durationSec: 100 } });
    await t.call('PUT', `/v1/video/${done}/progress`, { token: u.token, body: { positionSec: 99, durationSec: 100 } });
    const home = await t.call('GET', '/v1/home', { token: u.token });
    const row = home.json.sections.find((s: any) => s.key === 'continue_watching');
    expect(row.items.map((x: any) => x.id)).toEqual([half]);
    expect(row.items[0].progressSec).toBe(50);
    expect((await t.call('PUT', `/v1/video/${half}/progress`, { token: u.token, body: { positionSec: 500, durationSec: 100 } })).status).toBe(400);
  });

  it('comments: post, list, own delete, admin delete, and disabled comments', async () => {
    const photo = await t.seedItem('photos');
    const a = await t.newUser();
    const b = await t.newUser();
    const c1 = await t.call('POST', `/v1/photos/${photo}/comments`, { token: a.token, body: { body: '  nice  ' } });
    expect(c1.status).toBe(200);
    const c2 = await t.call('POST', `/v1/photos/${photo}/comments`, { token: b.token, body: { body: 'wow' } });
    expect((await t.call('POST', `/v1/photos/${photo}/comments`, { token: a.token, body: { body: '   ' } })).status).toBe(400);
    expect((await t.call('POST', `/v1/photos/${photo}/comments`, { token: a.token, body: { body: 'x'.repeat(1001) } })).status).toBe(400);
    const list = await t.call('GET', `/v1/photos/${photo}/comments`, { token: a.token });
    expect(list.json.items.map((x: any) => x.body).sort()).toEqual(['nice', 'wow']);

    expect((await t.call('DELETE', `/v1/comments/${c2.json.id}`, { token: a.token })).status).toBe(404); // not yours
    expect((await t.call('DELETE', `/v1/comments/${c1.json.id}`, { token: a.token })).status).toBe(200);
    const eng = await t.call('GET', `/admin/photos/${photo}/engagement`, { token: admin });
    expect(eng.json.comments.length).toBe(1);
    expect((await t.call('DELETE', `/admin/comments/${c2.json.id}`, { token: admin })).status).toBe(200);
    expect((await t.call('GET', `/v1/photos/${photo}/comments`, { token: a.token })).json.items.length).toBe(0);

    await t.call('PATCH', `/admin/photos/${photo}`, { token: admin, body: { comments_enabled: false } });
    expect((await t.call('POST', `/v1/photos/${photo}/comments`, { token: a.token, body: { body: 'again' } })).status).toBe(403);
  });

  it('photo feed tabs and likes', async () => {
    const hot = await t.seedItem('photos', { flags: ['hot'] });
    const plain = await t.seedItem('photos');
    const u = await t.newUser();
    const hotFeed = await t.call('GET', '/v1/photos?tab=hot', { token: u.token });
    const ids = hotFeed.json.items.map((x: any) => x.id);
    expect(ids).toContain(hot);
    expect(ids).not.toContain(plain);
    await t.call('PUT', `/v1/photo/${hot}/like`, { token: u.token });
    const again = await t.call('GET', '/v1/photos?tab=hot', { token: u.token });
    const it = again.json.items.find((x: any) => x.id === hot);
    expect(it.liked).toBe(true);
    expect(it.likes).toBe(1);
    expect((await t.call('GET', '/v1/photos?tab=bogus', { token: u.token })).status).toBe(400);
    const eng = await t.call('GET', `/admin/photos/${hot}/engagement`, { token: admin });
    expect(eng.json.likes.length).toBe(1);
  });

  it('liking something that does not exist or is a draft is a 404', async () => {
    const u = await t.newUser();
    const draft = await t.seedItem('videos', { published: false });
    expect((await t.call('PUT', `/v1/video/${draft}/like`, { token: u.token })).status).toBe(404);
    expect((await t.call('PUT', '/v1/video/00000000-0000-4000-8000-000000000000/like', { token: u.token })).status).toBe(404);
    expect((await t.call('PUT', '/v1/bogus/00000000-0000-4000-8000-000000000000/like', { token: u.token })).status).toBe(400);
  });
});

describe('users, subscriptions, plans, dashboard', () => {
  it('search, edit and grant a subscription with dates', async () => {
    const u = await t.newUser();
    const found = await t.call('GET', `/admin/users?search=${u.mobile.slice(-6)}`, { token: admin });
    expect(found.json.items.map((x: any) => x.id)).toContain(u.id);
    expect((await t.call('GET', '/admin/users?search=%25', { token: admin })).json.items.length).toBe(0); // % is literal, not a wildcard

    const start = new Date(Date.now() - 86400000).toISOString();
    const end = new Date(Date.now() + 10 * 86400000).toISOString();
    const g = await t.call('POST', `/admin/users/${u.id}/subscriptions`, { token: admin, body: { planId: 'B', startsAt: start, endsAt: end } });
    expect(g.status).toBe(200);
    expect((await t.call('GET', '/v1/me', { token: u.token })).json.subscription.planId).toBe('B');
    expect((await t.call('POST', `/admin/users/${u.id}/subscriptions`, { token: admin, body: { planId: 'B', startsAt: end, endsAt: start } })).status).toBe(400);

    // admin shortens the subscription so it already ended
    const past = new Date(Date.now() - 1000).toISOString();
    expect((await t.call('PATCH', `/admin/subscriptions/${g.json.id}`, { token: admin, body: { startsAt: new Date(Date.now() - 5 * 86400000).toISOString(), endsAt: past } })).status).toBe(200);
    expect((await t.call('GET', '/v1/me', { token: u.token })).json.subscription).toBeNull();
    const detail = await t.call('GET', `/admin/users/${u.id}`, { token: admin });
    expect(detail.json.subscriptions.length).toBe(1);
    expect((await t.call('GET', '/admin/users/00000000-0000-4000-8000-000000000000', { token: admin })).status).toBe(404);
  });

  it('user list filters: active, expired, blocked', async () => {
    const mk = async (name: string, mobile: string) => (await t.call('POST', '/admin/users', { token: admin, body: { name, mobile } })).json.id as string;
    const act = await mk('Fil Active', '9876511111'), exp = await mk('Fil Expired', '9876522222'), blk = await mk('Fil Blocked', '9876533333');
    const now = Date.now();
    await t.call('POST', `/admin/users/${act}/subscriptions`, { token: admin, body: { planId: 'A', startsAt: new Date(now - 86400000).toISOString(), endsAt: new Date(now + 86400000 * 5).toISOString() } });
    await t.db.query(`insert into subscriptions (user_id, plan_id, starts_at, ends_at) values ($1, 'A', now() - interval '20 days', now() - interval '1 day')`, [exp]);
    await t.call('PATCH', `/admin/users/${blk}`, { token: admin, body: { status: 'blocked' } });
    const names = async (f: string) => (await t.call('GET', `/admin/users?search=Fil%20&filter=${f}`, { token: admin })).json.items.map((x: any) => x.name).sort();
    expect(await names('active')).toEqual(['Fil Active']);
    expect(await names('expired')).toEqual(['Fil Expired']);
    expect(await names('blocked')).toEqual(['Fil Blocked']);
    expect((await names('all')).length).toBe(3);
    expect((await t.call('GET', '/admin/users?filter=nonsense', { token: admin })).status).toBe(400);
  });

  it('admin can add a user with a plan, who then signs in by OTP and has that plan', async () => {
    const end = new Date(Date.now() + 30 * 86400000).toISOString();
    const c = await t.call('POST', '/admin/users', { token: admin, body: { name: 'Added Ann', mobile: '98765 00011', planId: 'C', endsAt: end } });
    expect(c.status).toBe(200);
    const d = await t.call('GET', `/admin/users/${c.json.id}`, { token: admin });
    expect(d.json.user.mobile).toBe('+919876500011');
    expect(d.json.subscriptions[0].plan_id).toBe('C');
    // same mobile again, in a different spelling, is a clear conflict
    expect((await t.call('POST', '/admin/users', { token: admin, body: { name: 'Dup', mobile: '+919876500011' } })).status).toBe(409);
    // needs a contact, a valid mobile, and a real end date when a plan is chosen
    expect((await t.call('POST', '/admin/users', { token: admin, body: { name: 'No contact' } })).status).toBe(400);
    expect((await t.call('POST', '/admin/users', { token: admin, body: { name: 'Bad', mobile: '123' } })).status).toBe(400);
    expect((await t.call('POST', '/admin/users', { token: admin, body: { name: 'Bad plan', email: 'x@zc.test', planId: 'B' } })).status).toBe(400);
    // no plan is fine, and a failed plan insert must not leave a half-created user
    expect((await t.call('POST', '/admin/users', { token: admin, body: { name: 'Free Fred', email: 'Fred@ZC.test' } })).status).toBe(200);
    expect((await t.db.query(`select email from users where name = 'Free Fred'`)).rows[0].email).toBe('fred@zc.test');
    expect((await t.call('POST', '/admin/users', { token: admin, body: { name: 'Nope', email: 'nope@zc.test', planId: 'A', endsAt: new Date(Date.now() - 1000).toISOString() } })).status).toBe(400);
    expect((await t.db.query(`select 1 from users where email = 'nope@zc.test'`)).rowCount).toBe(0);
  });

  it('plan edits change what customers are charged, and are validated', async () => {
    expect((await t.call('PATCH', '/admin/plans/A', { token: admin, body: { name: 'Starter', pricePaise: 12900 } })).status).toBe(200);
    const u = await t.newUser();
    const plans = await t.call('GET', '/v1/plans', { token: u.token });
    expect(plans.json.items.find((p: any) => p.id === 'A')).toMatchObject({ name: 'Starter', price_paise: 12900 });
    const o = await t.call('POST', '/v1/payments/plan-order', { token: u.token, body: { planId: 'A' } });
    expect(o.json.amountPaise).toBe(12900);
    expect((await t.call('PATCH', '/admin/plans/A', { token: admin, body: { pricePaise: 0 } })).status).toBe(400);
    expect((await t.call('PATCH', '/admin/plans/Q', { token: admin, body: { pricePaise: 500 } })).status).toBe(400);
    // deactivating a plan stops new orders
    await t.call('PATCH', '/admin/plans/C', { token: admin, body: { active: false } });
    expect((await t.call('POST', '/v1/payments/plan-order', { token: u.token, body: { planId: 'C' } })).status).toBe(404);
  });

  it('dashboard numbers match the payments in the database', async () => {
    const before = (await t.call('GET', '/admin/dashboard', { token: admin })).json;
    const u = await t.newUser();
    const o = await t.call('POST', '/v1/payments/plan-order', { token: u.token, body: { planId: 'B' } });
    await t.call('POST', '/v1/payments/confirm', { token: u.token, body: { orderId: o.json.orderId, paymentId: 'pay_dash_1', signature: t.razorSig(o.json.orderId, 'pay_dash_1') } });
    const after = (await t.call('GET', '/admin/dashboard', { token: admin })).json;
    expect(after.totalUsers).toBe(before.totalUsers + 1);
    expect(after.newUsersThisWeek).toBe(before.newUsersThisWeek + 1);
    expect(after.revenueWeekPaise).toBe(before.revenueWeekPaise + 19900);
    expect(after.revenueMonthPaise).toBe(before.revenueMonthPaise + 19900);
    expect(after.activeSubscriptions).toBe(before.activeSubscriptions + 1);
    // signups are bucketed by Indian calendar day, as plain YYYY-MM-DD strings
    const todayIst = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
    expect(after.newUsersByDay.every((d: any) => /^\d{4}-\d{2}-\d{2}$/.test(d.day))).toBe(true);
    expect(after.newUsersByDay.find((d: any) => d.day === todayIst)).toBeTruthy();
    expect(after.recentPayments[0].amount_paise).toBe(19900);
    expect(typeof after.revenueWeekPaise).toBe('number');
    const pays = await t.call('GET', '/admin/payments', { token: admin });
    expect(pays.json.items[0].amount_paise).toBe(19900);
  });

  it('every admin action leaves an audit record', async () => {
    const n = await t.db.query('select count(*)::int as n from audit_log');
    expect(n.rows[0].n).toBeGreaterThan(5);
    const row = await t.db.query(`select admin_id, action from audit_log where action = 'video.create' limit 1`);
    expect(row.rows[0].admin_id).toBeTruthy();
  });
});

describe('customer account', () => {
  it('profile edit validates input', async () => {
    const u = await t.newUser();
    expect((await t.call('PATCH', '/v1/me', { token: u.token, body: { name: 'Swaroop', language: 'Tamil' } })).status).toBe(200);
    expect((await t.call('GET', '/v1/me', { token: u.token })).json.user.name).toBe('Swaroop');
    expect((await t.call('PATCH', '/v1/me', { token: u.token, body: { name: '' } })).status).toBe(400);
    expect((await t.call('PATCH', '/v1/me', { token: u.token, body: { language: 'Klingon' } })).status).toBe(400);
  });

  it('deleting the account signs out, frees the number, and allows a fresh signup', async () => {
    const u = await t.newUser();
    expect((await t.call('DELETE', '/v1/me', { token: u.token })).status).toBe(200);
    expect((await t.call('GET', '/v1/me', { token: u.token })).status).toBe(401);
    await t.db.query('delete from otp_requests where mobile = $1', [u.norm]);
    await t.call('POST', '/v1/auth/otp/request', { body: { mobile: u.mobile } });
    const again = await t.call('POST', '/v1/auth/otp/verify', { body: { mobile: u.mobile, code: t.sms.codes.get(u.norm), deviceId: 'device-after-delete' } });
    expect(again.status).toBe(200);
    expect(again.json.isNewUser).toBe(true);
  });
});

describe('http hygiene', () => {
  it('malformed JSON is a 400 and unknown routes a JSON 404', async () => {
    const r = await t.app.inject({ method: 'POST', url: '/v1/auth/otp/request', headers: { 'content-type': 'application/json' }, payload: '{bad json' });
    expect(r.statusCode).toBe(400);
    expect((await t.call('GET', '/nope')).status).toBe(404);
    expect((await t.call('GET', '/health')).json).toEqual({ ok: true });
  });

  it('never leaks internals in errors and sets security headers', async () => {
    const r = await t.call('GET', '/v1/me');
    expect(JSON.stringify(r.json)).not.toMatch(/stack|node_modules|select /i);
    expect(r.res.headers['x-content-type-options']).toBe('nosniff');
  });
});

describe('browser support (CORS, media, single item)', () => {
  it('allows preflight for PATCH, PUT and DELETE from a configured origin only', async () => {
    const app2 = await (await import('../src/app.js')).buildApp({ cfg: { ...t.cfg, CORS_ORIGINS: 'http://localhost:5174' }, db: t.db, sms: t.sms, google: t.google, razorpay: t.razorpay });
    for (const method of ['PATCH', 'PUT', 'DELETE']) {
      const r = await app2.app.inject({ method: 'OPTIONS', url: '/admin/videos/x', headers: { origin: 'http://localhost:5174', 'access-control-request-method': method, 'access-control-request-headers': 'authorization,content-type' } });
      expect(r.statusCode).toBe(204);
      expect(String(r.headers['access-control-allow-methods'])).toContain(method);
      expect(r.headers['access-control-allow-origin']).toBe('http://localhost:5174');
    }
    const evil = await app2.app.inject({ method: 'OPTIONS', url: '/admin/videos/x', headers: { origin: 'http://evil.example', 'access-control-request-method': 'PATCH' } });
    expect(evil.headers['access-control-allow-origin']).toBeUndefined();
    await app2.app.close();
  });

  it('media responses can be embedded by another origin', async () => {
    const id = await t.seedItem('videos');
    const key = (await t.db.query('select video_key from videos where id = $1', [id])).rows[0].video_key as string;
    const url = t.services.storage.signedUrl('GET', key, 60).url.replace('http://test.local', '');
    const { mkdirSync, writeFileSync } = await import('node:fs');
    const { dirname, join } = await import('node:path');
    mkdirSync(dirname(join(t.services.storage.root, key)), { recursive: true });
    writeFileSync(join(t.services.storage.root, key), 'x');
    const r = await t.app.inject({ method: 'GET', url });
    expect(r.headers['cross-origin-resource-policy']).toBe('cross-origin');
  });

  it('admin lists and single-item reads carry preview links but never raw storage keys', async () => {
    const id = await t.seedItem('photos', { title: 'Preview' });
    const one = await t.call('GET', `/admin/photos/${id}`, { token: admin });
    expect(one.status).toBe(200);
    expect(one.json.image_url).toContain('/media/file');
    expect(one.json.thumb_url).toContain('/media/file');
    expect(one.json).not.toHaveProperty('image_key');
    const list = await t.call('GET', '/admin/photos', { token: admin });
    expect(JSON.stringify(list.json)).not.toContain('"image_key"');
    expect((await t.call('GET', '/admin/photos/00000000-0000-4000-8000-000000000000', { token: admin })).status).toBe(404);
    expect((await t.call('GET', `/admin/photos/${id}`)).status).toBe(401);
    const v = await t.seedItem('videos', { media: false, published: false });
    expect((await t.call('GET', `/admin/videos/${v}`, { token: admin })).json.has_video).toBe(false);
  });
});

describe('pagination', () => {
  it('returns total and respects page and limit for videos, users and payments', async () => {
    for (let i = 0; i < 7; i++) await t.seedItem('videos');
    for (let i = 0; i < 3; i++) await t.newUser();
    const all = await t.call('GET', '/admin/videos?limit=5&page=1', { token: admin });
    const rest = await t.call('GET', '/admin/videos?limit=5&page=2', { token: admin });
    expect(all.json.items).toHaveLength(5);
    expect(all.json.total).toBeGreaterThanOrEqual(7);
    expect(all.json.limit).toBe(5);
    expect(rest.json.items.length).toBe(Math.min(5, all.json.total - 5));
    expect(rest.json.items[0].id).not.toBe(all.json.items[0].id);
    const users = await t.call('GET', '/admin/users?limit=5', { token: admin });
    expect(users.json.total).toBeGreaterThanOrEqual(3);
    expect(users.json.items.length).toBeLessThanOrEqual(5);
    const pay = await t.call('GET', '/admin/payments?limit=5', { token: admin });
    expect(typeof pay.json.total).toBe('number');
    expect((await t.call('GET', '/admin/videos?limit=1000', { token: admin })).status).toBe(400);
  });
});

describe('home cards for the hero and hover preview', () => {
  it('carry description and like/my-list state, and never hand a locked item a preview URL', async () => {
    const free = await t.seedItem('videos');
    const u = await t.newUser();
    await t.call('PUT', `/v1/video/${free}/like`, { token: u.token });
    await t.call('PUT', `/v1/video/${free}/my-list`, { token: u.token });
    const home = await t.call('GET', '/v1/home', { token: u.token });
    const cards = home.json.sections.flatMap((s: any) => s.items);
    expect(cards.length).toBeGreaterThan(0);
    for (const c of cards) {
      expect(typeof c.description).toBe('string');
      if (c.locked) expect(c.previewUrl).toBeNull();
      expect(typeof c.liked).toBe('boolean');
      expect(typeof c.inMyList).toBe('boolean');
    }
    const mine = cards.find((c: any) => c.id === free);
    if (mine) { expect(mine.liked).toBe(true); expect(mine.inMyList).toBe(true); }
  });
});

describe('photos: top 10 rank and locked preview', () => {
  it('ranks photos, moves a rank between photos, and gives locked ones only a teaser', async () => {
    const a = await t.seedItem('photos', { title: 'Rank A' });
    const b = await t.seedItem('photos', { title: 'Rank B' });
    const locked = await t.seedItem('photos', { title: 'Rank Locked', paid: true });
    await t.db.query(`update photos set preview_key = 'photos/x/preview-1.jpg' where id = $1`, [locked]);
    expect((await t.call('PATCH', `/admin/photos/${a}`, { token: admin, body: { top_rank: 1 } })).status).toBe(200);
    expect((await t.call('PATCH', `/admin/photos/${locked}`, { token: admin, body: { top_rank: 2 } })).status).toBe(200);
    // giving rank 1 to B takes it from A
    expect((await t.call('PATCH', `/admin/photos/${b}`, { token: admin, body: { top_rank: 1 } })).status).toBe(200);
    const ranks = await t.db.query('select id, top_rank from photos where top_rank is not null order by top_rank');
    expect(ranks.rows.map((r) => r.id)).toEqual([b, locked]);
    expect((await t.db.query('select top_rank from photos where id = $1', [a])).rows[0].top_rank).toBeNull();
    expect((await t.call('PATCH', `/admin/photos/${a}`, { token: admin, body: { top_rank: 11 } })).status).toBe(400);
    const u = await t.newUser();
    const home = await t.call('GET', '/v1/photos/home', { token: u.token });
    expect(home.status).toBe(200);
    const top = home.json.sections.find((s: any) => s.key === 'top10');
    expect(top.items.map((i: any) => i.rank)).toEqual([1, 2]);
    expect(top.items[0].imageUrl).toBeTruthy();
    const lk = top.items[1];
    expect(lk.locked).toBe(true);
    expect(lk.imageUrl).toBeNull();
    expect(lk.previewUrl).toContain('preview-1.jpg');
    expect(JSON.stringify(home.json)).not.toContain(`photos/${locked}`);
    // admin can upload a preview, and only for photos
    const slot = await t.call('POST', `/admin/photos/${locked}/upload-url`, { token: admin, body: { kind: 'preview', ext: 'jpg' } });
    expect(slot.status).toBe(200);
    const v = await t.seedItem('videos');
    expect((await t.call('POST', `/admin/videos/${v}/upload-url`, { token: admin, body: { kind: 'preview', ext: 'jpg' } })).status).toBe(400);
  });
});

describe('bts: top 10 rank and home rows', () => {
  it('ranks BTS items, moves a rank, and lists Top 10 first with ranks', async () => {
    const a = await t.seedItem('bts', { title: 'Bts A' });
    const b = await t.seedItem('bts', { title: 'Bts B' });
    expect((await t.call('PATCH', `/admin/bts/${a}`, { token: admin, body: { top_rank: 1 } })).status).toBe(200);
    expect((await t.call('PATCH', `/admin/bts/${b}`, { token: admin, body: { top_rank: 1 } })).status).toBe(200);
    expect((await t.db.query('select top_rank from bts where id = $1', [a])).rows[0].top_rank).toBeNull();
    expect((await t.call('PATCH', `/admin/bts/${a}`, { token: admin, body: { top_rank: 2 } })).status).toBe(200);
    expect((await t.call('PATCH', `/admin/bts/${a}`, { token: admin, body: { top_rank: 11 } })).status).toBe(400);
    const u = await t.newUser();
    const home = await t.call('GET', '/v1/bts/home', { token: u.token });
    expect(home.status).toBe(200);
    const top = home.json.sections.find((s: any) => s.key === 'top10');
    expect(top.items.map((i: any) => i.rank)).toEqual([1, 2]);
    expect(home.json.sections.map((s: any) => s.key)[0]).toBe('top10');
    expect(home.json.sections.some((s: any) => s.key === 'latest')).toBe(true);
    expect((await t.call('GET', '/v1/bts/home')).status).toBe(401);
  });
});

describe('bts detail page', () => {
  it('serves a BTS detail with like state and gates playback like videos', async () => {
    const free = await t.seedItem('bts', { title: 'Bts Detail Free' });
    const paid = await t.seedItem('bts', { title: 'Bts Detail Paid', paid: true });
    const u = await t.newUser();
    const d = await t.call('GET', `/v1/bts/${free}`, { token: u.token });
    expect(d.status).toBe(200);
    expect(d.json).toMatchObject({ id: free, type: 'bts', liked: false, inMyList: false, locked: false });
    await t.call('PUT', `/v1/bts/${free}/like`, { token: u.token });
    expect((await t.call('GET', `/v1/bts/${free}`, { token: u.token })).json).toMatchObject({ liked: true, likes: 1 });
    const p = await t.call('GET', `/v1/bts/${paid}`, { token: u.token });
    expect(p.json.locked).toBe(true);
    expect((await t.call('POST', `/v1/bts/${paid}/playback`, { token: u.token })).status).toBe(403);
    expect((await t.call('GET', `/v1/bts/${'00000000-0000-4000-8000-000000000000'}`, { token: u.token })).status).toBe(404);
    expect((await t.call('GET', `/v1/bts/${free}`)).status).toBe(401);
  });
});
