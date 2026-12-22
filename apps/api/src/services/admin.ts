import bcrypt from 'bcryptjs';
import type { Config } from '../config.js';
import { tx, type Db } from '../db.js';
import { badRequest, conflict, forbidden, notFound, unauthorized } from '../lib/errors.js';
import { normalizeMobile } from '../lib/crypto.js';
import { signAdminToken } from '../lib/tokens.js';
import type { ItemType } from '../domain/entitlement.js';
import { TABLE } from './access.js';
import type { AuthService } from './auth.js';
import type { Storage } from './storage.js';

const MAX_FAILS = 5;
const LOCK_MIN = 15;

export type ContentInput = Record<string, unknown>;

const COLUMNS: Record<ItemType, string[]> = {
  video: ['title', 'description', 'language', 'category', 'duration_sec', 'is_paid', 'price_paise', 'flag_main', 'flag_trending', 'flag_latest', 'flag_hot'],
  photo: ['caption', 'description', 'posted_as', 'is_paid', 'price_paise', 'flag_trending', 'flag_hot', 'flag_latest', 'comments_enabled', 'top_rank'],
  bts: ['title', 'description', 'duration_sec', 'is_paid', 'price_paise', 'flag_trending', 'flag_latest', 'flag_hot', 'top_rank'],
};
const MEDIA_FIELDS: Record<ItemType, { video?: string; thumb?: string; image?: string; preview?: string }> = {
  video: { video: 'video_key', thumb: 'thumbnail_key' },
  bts: { video: 'video_key', thumb: 'thumbnail_key' },
  photo: { image: 'image_key', preview: 'preview_key' },
};

export class AdminService {
  constructor(private db: Db, private cfg: Config, private auth: AuthService, private storage: Storage) {}

  async ensureOwner() {
    if (!this.cfg.ADMIN_EMAIL || !this.cfg.ADMIN_PASSWORD) return;
    if (this.cfg.ADMIN_PASSWORD.length < 12) throw new Error('ADMIN_PASSWORD must be at least 12 characters');
    const hash = await bcrypt.hash(this.cfg.ADMIN_PASSWORD, 12);
    await this.db.query(
      `insert into admins (email, password_hash, name, role) values ($1, $2, 'Owner', 'owner') on conflict (email) do nothing`,
      [this.cfg.ADMIN_EMAIL.toLowerCase(), hash],
    );
  }

  async login(email: string, password: string) {
    const r = await this.db.query('select * from admins where email = $1', [email.toLowerCase()]);
    const a = r.rows[0];
    // Same error and similar work whether or not the account exists.
    const hash = a?.password_hash ?? '$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidi';
    const ok = await bcrypt.compare(password, hash);
    if (!a) throw unauthorized('invalid_credentials', 'Incorrect email or password');
    if (a.disabled) throw forbidden('admin_disabled');
    if (a.locked_until && a.locked_until.getTime() > Date.now()) throw forbidden('admin_locked', 'Too many attempts. Try again later.');
    if (!ok) {
      await this.db.query(
        `update admins set
           locked_until = case when failed_attempts + 1 >= $2 then now() + ($3 || ' minutes')::interval else locked_until end,
           failed_attempts = case when failed_attempts + 1 >= $2 then 0 else failed_attempts + 1 end
         where id = $1`,
        [a.id, MAX_FAILS, LOCK_MIN],
      );
      throw unauthorized('invalid_credentials', 'Incorrect email or password');
    }
    await this.db.query('update admins set failed_attempts = 0, locked_until = null where id = $1', [a.id]);
    return { token: await signAdminToken(this.cfg, a.id, a.role), admin: { id: a.id as string, name: a.name as string, role: a.role as string } };
  }

  async audit(adminId: string, action: string, entity: string, entityId: string | null, detail?: unknown) {
    await this.db.query('insert into audit_log (admin_id, action, entity, entity_id, detail) values ($1, $2, $3, $4, $5)', [adminId, action, entity, entityId, detail ? JSON.stringify(detail) : null]);
  }

  async dashboard() {
    const [users, weekUsers, rev, methods, recent, subs] = await Promise.all([
      this.db.query(`select count(*)::int as n from users where status <> 'deleted'`),
      this.db.query(`select to_char(created_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as day, count(*)::int as n from users where created_at > now() - interval '7 days' group by 1 order by 1`),
      this.db.query(
        `select coalesce(sum(amount_paise) filter (where paid_at > now() - interval '7 days'), 0)::bigint as week,
                coalesce(sum(amount_paise) filter (where paid_at > now() - interval '30 days'), 0)::bigint as month
         from payments where status = 'paid'`,
      ),
      this.db.query(`select coalesce(method, 'unknown') as method, count(*)::int as n, sum(amount_paise)::bigint as total from payments where status = 'paid' group by 1 order by 2 desc`),
      this.db.query(`select p.id, p.amount_paise, p.method, p.paid_at, p.purpose, u.mobile, u.email from payments p join users u on u.id = p.user_id where p.status = 'paid' order by p.paid_at desc limit 10`),
      this.db.query(`select count(*)::int as n from subscriptions where status = 'active' and ends_at > now()`),
    ]);
    return {
      totalUsers: users.rows[0]!.n,
      activeSubscriptions: subs.rows[0]!.n,
      newUsersThisWeek: weekUsers.rows.reduce((s, r) => s + r.n, 0),
      newUsersByDay: weekUsers.rows,
      revenueWeekPaise: rev.rows[0]!.week,
      revenueMonthPaise: rev.rows[0]!.month,
      paymentMethods: methods.rows,
      recentPayments: recent.rows,
    };
  }

  async listUsers(search: string, page: number, filter: 'all' | 'active' | 'expired' | 'blocked' = 'all', limit = 25) {
    const like = `%${search.replace(/[%_\\]/g, '\\$&')}%`;
    const hasActive = `exists (select 1 from subscriptions s where s.user_id = u.id and s.status = 'active' and s.ends_at > now())`;
    const hadAny = `exists (select 1 from subscriptions s where s.user_id = u.id)`;
    const where = { all: 'true', active: `u.status = 'active' and ${hasActive}`, expired: `u.status = 'active' and not ${hasActive} and ${hadAny}`, blocked: `u.status = 'blocked'` }[filter];
    const r = await this.db.query(
      `select u.id, u.mobile, u.email, u.name, u.status, u.created_at,
         (select p.name || '|' || s.ends_at::text || '|' || s.starts_at::text from subscriptions s join plans p on p.id = s.plan_id where s.user_id = u.id and s.status = 'active' and s.ends_at > now() order by s.ends_at desc limit 1) as sub,
         (select p.name || '|' || s.ends_at::text || '|' || s.starts_at::text from subscriptions s join plans p on p.id = s.plan_id where s.user_id = u.id order by s.ends_at desc limit 1) as last_sub
       from users u where u.status <> 'deleted' and (${where}) and ($1 = '%%' or u.mobile ilike $1 or u.email ilike $1 or u.name ilike $1)
       order by u.created_at desc limit $2 offset $3`,
      [like, limit, (page - 1) * limit],
    );
    const t = await this.db.query(
      `select count(*)::int as n from users u where u.status <> 'deleted' and (${where}) and ($1 = '%%' or u.mobile ilike $1 or u.email ilike $1 or u.name ilike $1)`,
      [like],
    );
    return { items: r.rows, page, limit, total: t.rows[0].n as number };
  }

  async getUser(id: string) {
    const [u, subs, pays] = await Promise.all([
      this.db.query('select id, mobile, email, name, status, language, created_at from users where id = $1', [id]),
      this.db.query('select s.id, s.plan_id, s.starts_at, s.ends_at, s.status from subscriptions s where s.user_id = $1 order by s.ends_at desc', [id]),
      this.db.query('select id, amount_paise, method, status, purpose, created_at, paid_at from payments where user_id = $1 order by created_at desc limit 50', [id]),
    ]);
    if (!u.rows[0]) throw notFound('user_not_found');
    return { user: u.rows[0], subscriptions: subs.rows, payments: pays.rows };
  }

  async createUser(adminId: string, input: { name: string; mobile?: string; email?: string; planId?: string; startsAt?: Date; endsAt?: Date }) {
    const mobile = input.mobile ? normalizeMobile(input.mobile) : null;
    if (input.mobile && !mobile) throw badRequest('invalid_mobile', 'Enter a valid 10-digit Indian mobile number');
    const email = input.email ? input.email.trim().toLowerCase() : null;
    if (!mobile && !email) throw badRequest('contact_required', 'Enter a mobile number or an email');
    if (input.planId) {
      const startsAt = input.startsAt ?? new Date();
      if (!input.endsAt || !(input.endsAt > startsAt)) throw badRequest('invalid_dates', 'End date must be after start date');
      const plan = await this.db.query('select 1 from plans where id = $1', [input.planId]);
      if (!plan.rowCount) throw notFound('plan_not_found');
    }
    const id = await tx(this.db, async (c) => {
      let uid: string;
      try {
        const r = await c.query('insert into users (mobile, email, name) values ($1, $2, $3) returning id', [mobile, email, input.name]);
        uid = r.rows[0]!.id as string;
      } catch (e: any) {
        if (e?.code === '23505') throw conflict('user_exists', 'A user with this mobile or email already exists');
        throw e;
      }
      if (input.planId) {
        await c.query('insert into subscriptions (user_id, plan_id, starts_at, ends_at) values ($1, $2, $3, $4)', [uid, input.planId, input.startsAt ?? new Date(), input.endsAt]);
      }
      return uid;
    });
    await this.audit(adminId, 'user.create', 'user', id, { planId: input.planId ?? null });
    return { id };
  }

  async updateUser(adminId: string, id: string, patch: { name?: string; status?: 'active' | 'blocked' }) {
    const r = await this.db.query(`update users set name = coalesce($2, name), status = coalesce($3, status), updated_at = now() where id = $1 and status <> 'deleted' returning id, status`, [id, patch.name ?? null, patch.status ?? null]);
    if (!r.rows[0]) throw notFound('user_not_found');
    if (patch.status === 'blocked') await this.auth.revokeAllForUser(id, 'blocked'); // takes effect immediately
    await this.audit(adminId, 'user.update', 'user', id, patch);
  }

  async grantSubscription(adminId: string, userId: string, planId: string, startsAt: Date, endsAt: Date) {
    if (!(endsAt > startsAt)) throw badRequest('invalid_dates', 'End date must be after start date');
    const plan = await this.db.query('select 1 from plans where id = $1', [planId]);
    if (!plan.rowCount) throw notFound('plan_not_found');
    const u = await this.db.query('select 1 from users where id = $1', [userId]);
    if (!u.rowCount) throw notFound('user_not_found');
    const r = await this.db.query('insert into subscriptions (user_id, plan_id, starts_at, ends_at) values ($1, $2, $3, $4) returning id', [userId, planId, startsAt, endsAt]);
    await this.audit(adminId, 'subscription.grant', 'user', userId, { planId, startsAt, endsAt });
    return { id: r.rows[0]!.id as string };
  }

  async updateSubscriptionDates(adminId: string, subId: string, startsAt: Date, endsAt: Date) {
    if (!(endsAt > startsAt)) throw badRequest('invalid_dates', 'End date must be after start date');
    const r = await this.db.query('update subscriptions set starts_at = $2, ends_at = $3 where id = $1 returning id', [subId, startsAt, endsAt]);
    if (!r.rows[0]) throw notFound('subscription_not_found');
    await this.audit(adminId, 'subscription.dates', 'subscription', subId, { startsAt, endsAt });
  }

  // ---- content (videos / photos / bts) ----
  async createContent(adminId: string, type: ItemType, input: ContentInput) {
    const cols = COLUMNS[type].filter((c) => input[c] !== undefined);
    const vals = cols.map((c) => input[c]);
    if ((type === 'photo' || type === 'bts') && typeof input.top_rank === 'number') await this.db.query(`update ${TABLE[type]} set top_rank = null where top_rank = $1`, [input.top_rank]);
    const r = await this.db.query(
      `insert into ${TABLE[type]} (${cols.join(', ')}) values (${cols.map((_, i) => `$${i + 1}`).join(', ')}) returning id`,
      vals,
    );
    const id = r.rows[0]!.id as string;
    await this.audit(adminId, `${type}.create`, type, id);
    return { id };
  }

  async updateContent(adminId: string, type: ItemType, id: string, input: ContentInput) {
    const cols = COLUMNS[type].filter((c) => input[c] !== undefined);
    if (!cols.length) throw badRequest('nothing_to_update');
    const sets = cols.map((c, i) => `${c} = $${i + 2}`).join(', ');
    // A rank belongs to one photo: giving it to this one takes it from the previous holder.
    if ((type === 'photo' || type === 'bts') && typeof input.top_rank === 'number') await this.db.query(`update ${TABLE[type]} set top_rank = null where top_rank = $1 and id <> $2`, [input.top_rank, id]);
    try {
      const r = await this.db.query(`update ${TABLE[type]} set ${sets} where id = $1 returning id`, [id, ...cols.map((c) => input[c])]);
      if (!r.rows[0]) throw notFound('not_found');
    } catch (e: any) {
      if (e?.code === '23514') throw badRequest('invalid_price', 'A paid item needs a price');
      throw e;
    }
    await this.audit(adminId, `${type}.update`, type, id, input);
  }

  async setPublished(adminId: string, type: ItemType, id: string, published: boolean) {
    const m = MEDIA_FIELDS[type];
    const need = m.video ?? m.image!;
    const r = await this.db.query(`select ${need} as media from ${TABLE[type]} where id = $1`, [id]);
    if (!r.rows[0]) throw notFound('not_found');
    if (published && !r.rows[0].media) throw badRequest('media_required', 'Upload the file before publishing');
    await this.db.query(
      `update ${TABLE[type]} set status = $2, published_at = case when $2 = 'published' then coalesce(published_at, now()) else published_at end where id = $1`,
      [id, published ? 'published' : 'draft'],
    );
    await this.audit(adminId, `${type}.${published ? 'publish' : 'unpublish'}`, type, id);
  }

  async deleteContent(adminId: string, type: ItemType, id: string) {
    const r = await this.db.query(`delete from ${TABLE[type]} where id = $1 returning id`, [id]);
    if (!r.rows[0]) throw notFound('not_found');
    await this.db.query('delete from likes where item_type = $1 and item_id = $2', [type, id]);
    await this.db.query('delete from my_list where item_type = $1 and item_id = $2', [type, id]);
    await this.db.query('delete from watch_progress where item_type = $1 and item_id = $2', [type, id]);
    await this.audit(adminId, `${type}.delete`, type, id);
  }

  async listContent(type: ItemType, filter: string | undefined, page: number, limit = 25) {
    const where: string[] = [];
    if (filter === 'draft') where.push(`status = 'draft'`);
    else if (filter === 'paid') where.push('is_paid');
    else if (filter && ['main', 'trending', 'latest', 'hot'].includes(filter)) where.push(`flag_${filter}`);
    const w = where.length ? 'where ' + where.join(' and ') : '';
    const [r, t] = await Promise.all([
      this.db.query(`select * from ${TABLE[type]} ${w} order by created_at desc limit $1 offset $2`, [limit, (page - 1) * limit]),
      this.db.query(`select count(*)::int as n from ${TABLE[type]} ${w}`),
    ]);
    return { items: r.rows.map((x) => this.withMediaUrls(x)), page, limit, total: t.rows[0].n as number };
  }

  async getContent(type: ItemType, id: string) {
    const r = await this.db.query(`select * from ${TABLE[type]} where id = $1`, [id]);
    if (!r.rows[0]) throw notFound('not_found');
    return this.withMediaUrls(r.rows[0]);
  }

  /** Adds short-lived preview links so the panel can show thumbnails. Raw storage keys stay server side. */
  private withMediaUrls(row: Record<string, any>) {
    const { video_key, thumbnail_key, image_key, preview_key, ...rest } = row;
    const url = (k: string | null) => (k ? this.storage.signedUrl('GET', k, 3600).url : null);
    return { ...rest, has_video: !!video_key, has_preview: !!preview_key, thumb_url: url(thumbnail_key ?? image_key ?? null), image_url: url(image_key ?? null) };
  }

  /** Returns a short-lived signed upload URL. The browser PUTs the file directly to it. */
  async uploadSlot(adminId: string, type: ItemType, id: string, kind: 'video' | 'thumb' | 'image' | 'preview', ext: string) {
    const f = MEDIA_FIELDS[type];
    const col = kind === 'video' ? f.video : kind === 'thumb' ? f.thumb : kind === 'preview' ? f.preview : f.image;
    if (!col) throw badRequest('invalid_kind');
    const allowed = kind === 'video' ? ['mp4'] : ['jpg', 'jpeg', 'png', 'webp'];
    const e = ext.toLowerCase();
    if (!allowed.includes(e)) throw badRequest('invalid_file_type', `Allowed types: ${allowed.join(', ')}`);
    const ex = await this.db.query(`select 1 from ${TABLE[type]} where id = $1`, [id]);
    if (!ex.rowCount) throw notFound('not_found');
    const key = `${TABLE[type]}/${id}/${kind}-${Date.now()}.${e}`;
    await this.db.query(`update ${TABLE[type]} set ${col} = $2 where id = $1`, [id, key]);
    await this.audit(adminId, `${type}.upload`, type, id, { kind });
    return { key, ...this.storage.signedUrl('PUT', key, 3600) };
  }

  async deleteComment(adminId: string, commentId: string) {
    const r = await this.db.query('update comments set deleted_at = now() where id = $1 and deleted_at is null returning id', [commentId]);
    if (!r.rows[0]) throw notFound('not_found');
    await this.audit(adminId, 'comment.delete', 'comment', commentId);
  }

  async photoEngagement(photoId: string) {
    const [likes, comments] = await Promise.all([
      this.db.query(`select u.id, u.name, u.mobile, u.email, l.created_at from likes l join users u on u.id = l.user_id where l.item_type = 'photo' and l.item_id = $1 order by l.created_at desc limit 200`, [photoId]),
      this.db.query(`select c.id, c.body, c.created_at, u.name, u.mobile from comments c join users u on u.id = c.user_id where c.photo_id = $1 and c.deleted_at is null order by c.created_at desc limit 200`, [photoId]),
    ]);
    return { likes: likes.rows, comments: comments.rows };
  }

  async updatePlan(adminId: string, id: string, patch: { name?: string; pricePaise?: number; validityDays?: number; active?: boolean }) {
    const r = await this.db.query(
      `update plans set name = coalesce($2, name), price_paise = coalesce($3, price_paise), validity_days = coalesce($4, validity_days), active = coalesce($5, active) where id = $1 returning id`,
      [id, patch.name ?? null, patch.pricePaise ?? null, patch.validityDays ?? null, patch.active ?? null],
    );
    if (!r.rows[0]) throw notFound('plan_not_found');
    await this.audit(adminId, 'plan.update', 'plan', id, patch);
  }

  async listPayments(page: number, limit = 25) {
    const r = await this.db.query(
      `select p.id, p.amount_paise, p.method, p.status, p.purpose, p.plan_id, p.item_type, p.created_at, p.paid_at, u.mobile, u.email
       from payments p join users u on u.id = p.user_id order by p.created_at desc limit $1 offset $2`,
      [limit, (page - 1) * limit],
    );
    const t = await this.db.query('select count(*)::int as n from payments');
    return { items: r.rows, page, limit, total: t.rows[0].n as number };
  }
}
