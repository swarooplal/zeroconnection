import type { Config } from '../config.js';
import { tx, type Db } from '../db.js';
import { AppError, forbidden, tooMany, unauthorized, badRequest } from '../lib/errors.js';
import { hashOtp, normalizeMobile, randomOtp, randomToken, safeEqual, sha256 } from '../lib/crypto.js';
import { signUserToken } from '../lib/tokens.js';
import type { GoogleVerifier } from './google.js';
import type { SmsProvider } from './sms.js';

const OTP_TTL_MS = 5 * 60_000;
const OTP_MAX_ATTEMPTS = 5;
const OTP_MAX_PER_WINDOW = 5;
const OTP_WINDOW_MS = 10 * 60_000;
const OTP_COOLDOWN_MS = 30_000;

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresInSec: number;
}
export interface DeviceInfo {
  deviceId: string;
  deviceName?: string;
}

export class AuthService {
  constructor(private db: Db, private cfg: Config, private sms: SmsProvider, private google: GoogleVerifier) {}

  async requestOtp(rawMobile: string): Promise<{ expiresInSec: number }> {
    const mobile = normalizeMobile(rawMobile);
    if (!mobile) throw badRequest('invalid_mobile', 'Enter a valid 10-digit Indian mobile number');

    const recent = await this.db.query<{ n: number; last: Date | null }>(
      `select count(*)::int as n, max(created_at) as last from otp_requests where mobile = $1 and created_at > now() - ($2 || ' milliseconds')::interval`,
      [mobile, OTP_WINDOW_MS],
    );
    const { n, last } = recent.rows[0]!;
    if (n >= OTP_MAX_PER_WINDOW) throw tooMany('otp_rate_limited', 'Too many OTP requests. Try again in a few minutes.');
    if (last && Date.now() - last.getTime() < OTP_COOLDOWN_MS) throw tooMany('otp_cooldown', 'Please wait before requesting another OTP.');

    const code = randomOtp();
    await this.db.query(`insert into otp_requests (mobile, code_hash, expires_at) values ($1, $2, now() + ($3 || ' milliseconds')::interval)`, [
      mobile,
      hashOtp(this.cfg.OTP_PEPPER, mobile, code),
      OTP_TTL_MS,
    ]);
    await this.sms.sendOtp(mobile, code);
    return { expiresInSec: OTP_TTL_MS / 1000 };
  }

  async verifyOtp(rawMobile: string, code: string, device: DeviceInfo): Promise<TokenPair & { isNewUser: boolean }> {
    const mobile = normalizeMobile(rawMobile);
    if (!mobile) throw badRequest('invalid_mobile');

    return tx(this.db, async (c) => {
      const r = await c.query<{ id: string; code_hash: string; attempts: number }>(
        `select id, code_hash, attempts from otp_requests
         where mobile = $1 and consumed_at is null and expires_at > now()
         order by created_at desc limit 1 for update`,
        [mobile],
      );
      const otp = r.rows[0];
      if (!otp) throw badRequest('otp_invalid', 'OTP expired or not requested');
      if (otp.attempts >= OTP_MAX_ATTEMPTS) throw tooMany('otp_locked', 'Too many wrong attempts. Request a new OTP.');

      if (!safeEqual(otp.code_hash, hashOtp(this.cfg.OTP_PEPPER, mobile, code))) {
        await c.query('update otp_requests set attempts = attempts + 1 where id = $1', [otp.id]);
        // Must commit the attempt counter, so throw after the transaction body via a marker.
        throw new OtpMismatch();
      }
      await c.query('update otp_requests set consumed_at = now() where id = $1', [otp.id]);

      const up = await c.query<{ id: string; status: string; created: boolean }>(
        `insert into users (mobile) values ($1)
         on conflict (mobile) do update set updated_at = now()
         returning id, status, (xmax = 0) as created`,
        [mobile],
      );
      const user = up.rows[0]!;
      if (user.status !== 'active') throw forbidden('account_blocked', 'This account is blocked. Contact support.');
      const pair = await this.createSession(c, user.id, device);
      return { ...pair, isNewUser: user.created };
    }).catch(async (e) => {
      if (e instanceof OtpMismatch) {
        // transaction rolled back; persist the failed attempt separately
        await this.db.query(
          `update otp_requests set attempts = attempts + 1
           where id = (select id from otp_requests where mobile = $1 and consumed_at is null and expires_at > now() order by created_at desc limit 1)`,
          [mobile],
        );
        throw badRequest('otp_invalid', 'Incorrect OTP');
      }
      throw e;
    });
  }

  async googleLogin(idToken: string, device: DeviceInfo): Promise<TokenPair & { isNewUser: boolean }> {
    let id;
    try {
      id = await this.google.verify(idToken);
    } catch {
      throw unauthorized('google_invalid', 'Google sign-in failed');
    }
    if (!id.emailVerified) throw unauthorized('google_unverified', 'Google email is not verified');

    return tx(this.db, async (c) => {
      // Serialise first-time sign-ins for the same email so two simultaneous requests cannot both insert.
      await c.query('select pg_advisory_xact_lock(hashtext($1))', ['google:' + id.email]);
      // Link by google_sub first, then by verified email, otherwise create.
      let row = (await c.query<{ id: string; status: string }>('select id, status from users where google_sub = $1', [id.sub])).rows[0];
      let created = false;
      if (!row) {
        const byEmail = (await c.query<{ id: string; status: string }>('select id, status from users where email = $1', [id.email])).rows[0];
        if (byEmail) {
          await c.query('update users set google_sub = $2, updated_at = now() where id = $1', [byEmail.id, id.sub]);
          row = byEmail;
        } else {
          row = (await c.query<{ id: string; status: string }>(`insert into users (email, google_sub, name) values ($1, $2, $3) returning id, status`, [id.email, id.sub, id.name])).rows[0]!;
          created = true;
        }
      }
      if (row.status !== 'active') throw forbidden('account_blocked', 'This account is blocked. Contact support.');
      const pair = await this.createSession(c, row.id, device);
      return { ...pair, isNewUser: created };
    });
  }

  /** Revokes any existing session (one device at a time) and issues a new one. Must run inside a transaction. */
  private async createSession(c: import('pg').PoolClient, userId: string, device: DeviceInfo): Promise<TokenPair> {
    if (!device.deviceId || device.deviceId.length > 200) throw badRequest('invalid_device');
    await c.query('select pg_advisory_xact_lock(hashtext($1))', [userId]);
    await c.query(`update sessions set revoked_at = now(), revoked_reason = 'replaced' where user_id = $1 and revoked_at is null`, [userId]);
    const secret = randomToken(32);
    const s = await c.query<{ id: string }>(
      `insert into sessions (user_id, device_id, device_name, refresh_hash, expires_at)
       values ($1, $2, $3, $4, now() + ($5 || ' days')::interval) returning id`,
      [userId, device.deviceId, device.deviceName ?? null, sha256(secret), this.cfg.REFRESH_TTL_DAYS],
    );
    const sid = s.rows[0]!.id;
    return { accessToken: await signUserToken(this.cfg, userId, sid), refreshToken: `${sid}.${secret}`, expiresInSec: this.cfg.ACCESS_TTL_MIN * 60 };
  }

  async refresh(refreshToken: string, deviceId: string): Promise<TokenPair> {
    const dot = refreshToken.indexOf('.');
    const sid = refreshToken.slice(0, dot);
    const secret = refreshToken.slice(dot + 1);
    if (dot < 0 || !/^[0-9a-f-]{36}$/.test(sid) || !secret) throw unauthorized('invalid_refresh');

    let reuse = false;
    const result = await tx(this.db, async (c) => {
      const r = await c.query<{ id: string; user_id: string; device_id: string; refresh_hash: string; prev_refresh_hash: string | null; revoked_at: Date | null; expires_at: Date; status: string }>(
        `select s.id, s.user_id, s.device_id, s.refresh_hash, s.prev_refresh_hash, s.revoked_at, s.expires_at, u.status
         from sessions s join users u on u.id = s.user_id where s.id = $1 for update of s`,
        [sid],
      );
      const s = r.rows[0];
      if (!s || s.revoked_at) throw unauthorized('session_revoked', 'Signed out. Please log in again.');
      if (s.expires_at.getTime() < Date.now()) throw unauthorized('session_expired', 'Session expired. Please log in again.');
      if (s.status !== 'active') throw forbidden('account_blocked');
      if (s.device_id !== deviceId) throw unauthorized('device_mismatch');

      const h = sha256(secret);
      if (s.prev_refresh_hash && safeEqual(s.prev_refresh_hash, h)) {
        // An already-rotated token was presented again: assume theft, kill the session.
        await c.query(`update sessions set revoked_at = now(), revoked_reason = 'reuse' where id = $1`, [s.id]);
        reuse = true;
        return null;
      }
      if (!safeEqual(s.refresh_hash, h)) throw unauthorized('invalid_refresh');

      const next = randomToken(32);
      await c.query(
        `update sessions set prev_refresh_hash = refresh_hash, refresh_hash = $2, last_seen_at = now(),
           expires_at = now() + ($3 || ' days')::interval where id = $1`,
        [s.id, sha256(next), this.cfg.REFRESH_TTL_DAYS],
      );
      return { userId: s.user_id, sid: s.id, next };
    });
    if (reuse || !result) throw unauthorized('refresh_reuse', 'Session invalidated. Please log in again.');
    return { accessToken: await signUserToken(this.cfg, result.userId, result.sid), refreshToken: `${result.sid}.${result.next}`, expiresInSec: this.cfg.ACCESS_TTL_MIN * 60 };
  }

  async logout(sessionId: string) {
    await this.db.query(`update sessions set revoked_at = now(), revoked_reason = 'logout' where id = $1 and revoked_at is null`, [sessionId]);
  }

  /** Verifies the session behind an access token is still the live one and the user is active. */
  async checkSession(userId: string, sessionId: string): Promise<{ id: string; name: string }> {
    const r = await this.db.query<{ revoked_at: Date | null; reason: string | null; expires_at: Date; status: string; name: string }>(
      `select s.revoked_at, s.revoked_reason as reason, s.expires_at, u.status, u.name
       from sessions s join users u on u.id = s.user_id where s.id = $1 and s.user_id = $2`,
      [sessionId, userId],
    );
    const s = r.rows[0];
    if (!s) throw unauthorized('session_revoked');
    if (s.status === 'blocked') throw forbidden('account_blocked', 'This account is blocked. Contact support.');
    if (s.status !== 'active') throw unauthorized('session_revoked');
    if (s.revoked_at) throw unauthorized(s.reason === 'replaced' ? 'logged_in_elsewhere' : 'session_revoked', s.reason === 'replaced' ? 'You were signed out because this account was used on another device.' : 'Signed out.');
    if (s.expires_at.getTime() < Date.now()) throw unauthorized('session_expired');
    return { id: userId, name: s.name };
  }

  async revokeAllForUser(userId: string, reason: 'blocked' | 'admin' | 'deleted') {
    await this.db.query(`update sessions set revoked_at = now(), revoked_reason = $2 where user_id = $1 and revoked_at is null`, [userId, reason]);
  }
}

class OtpMismatch extends AppError {
  constructor() {
    super(400, 'otp_invalid');
  }
}
