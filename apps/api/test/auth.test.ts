import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setup, type Ctx } from './helpers.js';

let t: Ctx;
beforeAll(async () => {
  t = await setup();
});
afterAll(async () => {
  await t.teardown();
});

describe('OTP login', () => {
  it('rejects an invalid mobile number', async () => {
    const r = await t.call('POST', '/v1/auth/otp/request', { body: { mobile: '12345' } });
    expect(r.status).toBe(400);
    expect(r.json.error.code).toBe('invalid_mobile');
  });

  it('logs in with the right OTP and creates the user once', async () => {
    const u = await t.newUser();
    expect(u.token).toBeTruthy();
    const me = await t.call('GET', '/v1/me', { token: u.token });
    expect(me.status).toBe(200);
    expect(me.json.user.mobile).toBe(u.norm);
    expect(me.json.subscription).toBeNull();
    // logging in again reuses the same user
    await t.db.query('delete from otp_requests where mobile = $1', [u.norm]); // skip cooldown
    await t.call('POST', '/v1/auth/otp/request', { body: { mobile: u.mobile } });
    const again = await t.call('POST', '/v1/auth/otp/verify', { body: { mobile: u.mobile, code: t.sms.codes.get(u.norm), deviceId: 'another-device-1' } });
    expect(again.json.isNewUser).toBe(false);
    const n = await t.db.query('select count(*)::int as n from users where mobile = $1', [u.norm]);
    expect(n.rows[0].n).toBe(1);
  });

  it('does not store the OTP in plain text', async () => {
    const u = await t.newUser();
    const code = t.sms.codes.get(u.norm)!;
    const r = await t.db.query('select code_hash from otp_requests where mobile = $1', [u.norm]);
    expect(r.rows.every((x) => x.code_hash !== code && x.code_hash.length === 64)).toBe(true);
  });

  it('rejects a wrong code, and locks the OTP after 5 wrong tries even if the right code follows', async () => {
    const mobile = '9876500001';
    const norm = '+91' + mobile;
    await t.call('POST', '/v1/auth/otp/request', { body: { mobile } });
    const good = t.sms.codes.get(norm)!;
    const bad = good === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) {
      const r = await t.call('POST', '/v1/auth/otp/verify', { body: { mobile, code: bad, deviceId: 'device-aaaaaa' } });
      expect(r.status).toBe(400);
      expect(r.json.error.code).toBe('otp_invalid');
    }
    const locked = await t.call('POST', '/v1/auth/otp/verify', { body: { mobile, code: good, deviceId: 'device-aaaaaa' } });
    expect(locked.status).toBe(429);
    expect(locked.json.error.code).toBe('otp_locked');
  });

  it('an OTP can only be used once', async () => {
    const mobile = '9876500002';
    const norm = '+91' + mobile;
    await t.call('POST', '/v1/auth/otp/request', { body: { mobile } });
    const code = t.sms.codes.get(norm)!;
    expect((await t.call('POST', '/v1/auth/otp/verify', { body: { mobile, code, deviceId: 'device-bbbbbb' } })).status).toBe(200);
    expect((await t.call('POST', '/v1/auth/otp/verify', { body: { mobile, code, deviceId: 'device-bbbbbb' } })).status).toBe(400);
  });

  it('expired OTPs are refused', async () => {
    const mobile = '9876500003';
    const norm = '+91' + mobile;
    await t.call('POST', '/v1/auth/otp/request', { body: { mobile } });
    await t.db.query(`update otp_requests set expires_at = now() - interval '1 second' where mobile = $1`, [norm]);
    const r = await t.call('POST', '/v1/auth/otp/verify', { body: { mobile, code: t.sms.codes.get(norm), deviceId: 'device-cccccc' } });
    expect(r.status).toBe(400);
  });

  it('enforces a cooldown and a per-window request cap', async () => {
    const mobile = '9876500004';
    expect((await t.call('POST', '/v1/auth/otp/request', { body: { mobile } })).status).toBe(200);
    const second = await t.call('POST', '/v1/auth/otp/request', { body: { mobile } });
    expect(second.status).toBe(429);
    expect(second.json.error.code).toBe('otp_cooldown');
    // backdate to skip the cooldown and hit the cap
    for (let i = 0; i < 4; i++) {
      await t.db.query(`update otp_requests set created_at = created_at - interval '1 minute' where mobile = $1`, ['+91' + mobile]);
      await t.call('POST', '/v1/auth/otp/request', { body: { mobile } });
    }
    await t.db.query(`update otp_requests set created_at = created_at - interval '1 minute' where mobile = $1`, ['+91' + mobile]);
    const capped = await t.call('POST', '/v1/auth/otp/request', { body: { mobile } });
    expect(capped.status).toBe(429);
    expect(capped.json.error.code).toBe('otp_rate_limited');
  });

  it('normalises +91, 91 and 0 prefixes to the same account', async () => {
    const base = '9123456780';
    await t.call('POST', '/v1/auth/otp/request', { body: { mobile: '+91 ' + base } });
    const code = t.sms.codes.get('+91' + base)!;
    const r = await t.call('POST', '/v1/auth/otp/verify', { body: { mobile: '0' + base, code, deviceId: 'device-dddddd' } });
    expect(r.status).toBe(200);
  });
});

describe('sessions: one device at a time', () => {
  it('a new login on another device signs the first one out immediately', async () => {
    const a = await t.newUser('device-phone-aa');
    expect((await t.call('GET', '/v1/me', { token: a.token })).status).toBe(200);

    await t.db.query('delete from otp_requests where mobile = $1', [a.norm]);
    await t.call('POST', '/v1/auth/otp/request', { body: { mobile: a.mobile } });
    const b = await t.call('POST', '/v1/auth/otp/verify', { body: { mobile: a.mobile, code: t.sms.codes.get(a.norm), deviceId: 'device-tablet-bb' } });
    expect(b.status).toBe(200);

    const old = await t.call('GET', '/v1/me', { token: a.token });
    expect(old.status).toBe(401);
    expect(old.json.error.code).toBe('logged_in_elsewhere');
    expect((await t.call('GET', '/v1/me', { token: b.json.accessToken })).status).toBe(200);

    const active = await t.db.query('select count(*)::int as n from sessions where user_id = $1 and revoked_at is null', [a.id]);
    expect(active.rows[0].n).toBe(1);
  });

  it('simultaneous logins never leave two active sessions (and never crash)', async () => {
    t.google.identities.set('conc-token-aaaaaaaaaaaa', { sub: 'sub-conc', email: 'conc@example.com', emailVerified: true, name: 'Conc' });
    // First-time sign-in races: 8 devices at once for a brand-new account.
    const first = await Promise.all(Array.from({ length: 8 }, (_, i) => t.services.auth.googleLogin('conc-token-aaaaaaaaaaaa', { deviceId: 'device-conc-' + i })));
    expect(first.length).toBe(8);
    expect(first.filter((x) => x.isNewUser).length).toBe(1);
    const user = await t.db.query(`select id from users where google_sub = 'sub-conc'`);
    expect(user.rowCount).toBe(1);
    // Repeat races for an existing account.
    await Promise.all(Array.from({ length: 8 }, (_, i) => t.services.auth.googleLogin('conc-token-aaaaaaaaaaaa', { deviceId: 'device-conc-again-' + i })));
    const active = await t.db.query('select count(*)::int as n from sessions where user_id = $1 and revoked_at is null', [user.rows[0].id]);
    expect(active.rows[0].n).toBe(1);
  });

  it('refresh rotates the token, and replaying an old refresh token kills the session', async () => {
    const u = await t.newUser('device-refresh-1');
    const r1 = await t.call('POST', '/v1/auth/refresh', { body: { refreshToken: u.refresh, deviceId: u.deviceId } });
    expect(r1.status).toBe(200);
    expect(r1.json.refreshToken).not.toBe(u.refresh);
    expect((await t.call('GET', '/v1/me', { token: r1.json.accessToken })).status).toBe(200);

    // replay the OLD token (looks like theft)
    const replay = await t.call('POST', '/v1/auth/refresh', { body: { refreshToken: u.refresh, deviceId: u.deviceId } });
    expect(replay.status).toBe(401);
    expect(replay.json.error.code).toBe('refresh_reuse');
    // the legitimate newest token is now dead too
    const after = await t.call('POST', '/v1/auth/refresh', { body: { refreshToken: r1.json.refreshToken, deviceId: u.deviceId } });
    expect(after.status).toBe(401);
    expect((await t.call('GET', '/v1/me', { token: r1.json.accessToken })).status).toBe(401);
  });

  it('refresh fails from a different device or with garbage', async () => {
    const u = await t.newUser('device-refresh-2');
    expect((await t.call('POST', '/v1/auth/refresh', { body: { refreshToken: u.refresh, deviceId: 'some-other-device' } })).status).toBe(401);
    expect((await t.call('POST', '/v1/auth/refresh', { body: { refreshToken: 'x'.repeat(50), deviceId: u.deviceId } })).status).toBe(401);
  });

  it('logout revokes the session', async () => {
    const u = await t.newUser();
    expect((await t.call('POST', '/v1/auth/logout', { token: u.token })).status).toBe(200);
    expect((await t.call('GET', '/v1/me', { token: u.token })).status).toBe(401);
    expect((await t.call('POST', '/v1/auth/refresh', { body: { refreshToken: u.refresh, deviceId: u.deviceId } })).status).toBe(401);
  });

  it('rejects missing, malformed and tampered tokens', async () => {
    expect((await t.call('GET', '/v1/me')).status).toBe(401);
    expect((await t.call('GET', '/v1/me', { token: 'not.a.jwt' })).status).toBe(401);
    const u = await t.newUser();
    const tampered = u.token.slice(0, -3) + (u.token.endsWith('abc') ? 'xyz' : 'abc');
    expect((await t.call('GET', '/v1/me', { token: tampered })).status).toBe(401);
  });

  it('an admin token cannot be used on customer routes and vice versa', async () => {
    const adminToken = await t.adminLogin();
    expect((await t.call('GET', '/v1/me', { token: adminToken })).status).toBe(401);
    const u = await t.newUser();
    expect((await t.call('GET', '/admin/dashboard', { token: u.token })).status).toBe(401);
  });
});

describe('blocked users', () => {
  it('cannot log in, and blocking ends an existing session at once', async () => {
    const u = await t.newUser();
    const adminToken = await t.adminLogin();
    const r = await t.call('PATCH', `/admin/users/${u.id}`, { token: adminToken, body: { status: 'blocked' } });
    expect(r.status).toBe(200);
    const stale = await t.call('GET', '/v1/me', { token: u.token });
    expect(stale.status).toBe(403);
    expect(stale.json.error.code).toBe('account_blocked');
    const refresh = await t.call('POST', '/v1/auth/refresh', { body: { refreshToken: u.refresh, deviceId: u.deviceId } });
    expect(refresh.status).toBeGreaterThanOrEqual(401);

    await t.db.query('delete from otp_requests where mobile = $1', [u.norm]);
    await t.call('POST', '/v1/auth/otp/request', { body: { mobile: u.mobile } });
    const login = await t.call('POST', '/v1/auth/otp/verify', { body: { mobile: u.mobile, code: t.sms.codes.get(u.norm), deviceId: 'device-blocked-1' } });
    expect(login.status).toBe(403);
    expect(login.json.error.code).toBe('account_blocked');

    // unblocking restores login
    await t.call('PATCH', `/admin/users/${u.id}`, { token: adminToken, body: { status: 'active' } });
    await t.db.query('delete from otp_requests where mobile = $1', [u.norm]);
    await t.call('POST', '/v1/auth/otp/request', { body: { mobile: u.mobile } });
    const ok = await t.call('POST', '/v1/auth/otp/verify', { body: { mobile: u.mobile, code: t.sms.codes.get(u.norm), deviceId: 'device-blocked-1' } });
    expect(ok.status).toBe(200);
  });
});

describe('Google login', () => {
  it('creates a user, then logs the same user in again', async () => {
    t.google.identities.set('g1', { sub: 'sub-1', email: 'Person@Example.com'.toLowerCase(), emailVerified: true, name: 'Person' });
    const a = await t.call('POST', '/v1/auth/google', { body: { idToken: 'g1'.padEnd(20, 'x'), deviceId: 'device-google-1' } });
    expect(a.status).toBe(401); // unknown token string
    t.google.identities.set('g1'.padEnd(20, 'x'), { sub: 'sub-1', email: 'person@example.com', emailVerified: true, name: 'Person' });
    const b = await t.call('POST', '/v1/auth/google', { body: { idToken: 'g1'.padEnd(20, 'x'), deviceId: 'device-google-1' } });
    expect(b.status).toBe(200);
    expect(b.json.isNewUser).toBe(true);
    const c = await t.call('POST', '/v1/auth/google', { body: { idToken: 'g1'.padEnd(20, 'x'), deviceId: 'device-google-2' } });
    expect(c.json.isNewUser).toBe(false);
    expect((await t.call('GET', '/v1/me', { token: b.json.accessToken })).status).toBe(401); // replaced by device 2
  });

  it('refuses an unverified Google email', async () => {
    const tok = 'unverified-token-aaaaaaa';
    t.google.identities.set(tok, { sub: 'sub-2', email: 'u@example.com', emailVerified: false, name: '' });
    const r = await t.call('POST', '/v1/auth/google', { body: { idToken: tok, deviceId: 'device-google-3' } });
    expect(r.status).toBe(401);
  });
});
