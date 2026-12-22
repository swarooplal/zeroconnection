import type { Db } from '../db.js';
import { canAccess, type ActivePlan, type ItemType } from '../domain/entitlement.js';
import { badRequest, forbidden, notFound } from '../lib/errors.js';
import { getActivePlan, TABLE } from './access.js';
import type { Storage } from './storage.js';

export const LANGUAGES = ['Tamil', 'Malayalam', 'Hindi'] as const;
const FLAG_COL = { trending: 'flag_trending', latest: 'flag_latest', hot: 'flag_hot' } as const;
const ROW_LIMIT = 20;

interface Viewer {
  plan: ActivePlan | null;
  purchased: Set<string>;
}

export class ContentService {
  constructor(private db: Db, private storage: Storage) {}

  private async viewer(userId: string): Promise<Viewer> {
    const [plan, p] = await Promise.all([getActivePlan(this.db, userId), this.db.query('select item_type, item_id from purchases where user_id = $1', [userId])]);
    return { plan, purchased: new Set(p.rows.map((r) => `${r.item_type}:${r.item_id}`)) };
  }

  private locked(v: Viewer, type: ItemType, id: string, isPaid: boolean) {
    return !canAccess(v.plan, v.purchased.has(`${type}:${id}`), type, isPaid).allowed;
  }

  private thumb(key: string | null) {
    return key ? this.storage.signedUrl('GET', key, 3600).url : null;
  }

  private card(v: Viewer, type: 'video' | 'bts', r: any) {
    const locked = this.locked(v, type, r.id, r.is_paid);
    return {
      id: r.id as string,
      type,
      title: r.title as string,
      thumbnailUrl: this.thumb(r.thumbnail_key),
      durationSec: r.duration_sec as number,
      isPaid: r.is_paid as boolean,
      pricePaise: r.price_paise as number | null,
      locked,
      language: (r.language as string | undefined) ?? null,
      rank: (r.top_rank as number | null | undefined) ?? null,
      description: ((r.description as string | undefined) ?? '').slice(0, 220),
      // Same entitlement as playback: a locked item never gets a media URL. No view is counted for previews.
      previewUrl: !locked && r.video_key ? this.storage.signedUrl('GET', r.video_key, 3600).url : null,
    };
  }

  async home(userId: string) {
    const v = await this.viewer(userId);
    const pub = `status = 'published'`;
    const q = (where: string, order: string) => this.db.query(`select * from videos where ${pub} ${where} order by ${order} limit ${ROW_LIMIT}`);
    const [mine, main, trending, latest, hot, cont, ...langs] = await Promise.all([
      this.db.query(
        `select 'like' as k, item_id from likes where user_id = $1 and item_type = 'video'
         union all select 'list' as k, item_id from my_list where user_id = $1 and item_type = 'video'`,
        [userId],
      ),
      q('and flag_main', 'published_at desc'),
      q('and flag_trending', 'published_at desc'),
      q('and flag_latest', 'published_at desc'),
      q('and flag_hot', 'published_at desc'),
      this.db.query(
        `select v.*, w.position_sec, w.duration_sec as w_duration from watch_progress w join videos v on v.id = w.item_id
         where w.user_id = $1 and w.item_type = 'video' and v.status = 'published' and w.position_sec > 0 and w.position_sec < w.duration_sec * 0.95
         order by w.updated_at desc limit ${ROW_LIMIT}`,
        [userId],
      ),
      ...LANGUAGES.map((l) => this.db.query(`select * from videos where ${pub} and language = $1 order by published_at desc limit ${ROW_LIMIT}`, [l])),
    ]);
    const liked = new Set(mine.rows.filter((r) => r.k === 'like').map((r) => r.item_id as string));
    const listed = new Set(mine.rows.filter((r) => r.k === 'list').map((r) => r.item_id as string));
    const mk = (rows: any[]) => rows.map((r) => ({ ...this.card(v, 'video', r), liked: liked.has(r.id), inMyList: listed.has(r.id) }));
    const sections = [
      { key: 'latest_watch', title: 'Latest watch', items: mk(main.rows) },
      { key: 'continue_watching', title: 'Continue watching', items: cont.rows.map((r) => ({ ...this.card(v, 'video', r), liked: liked.has(r.id), inMyList: listed.has(r.id), progressSec: r.position_sec as number })) },
      { key: 'trending', title: 'Trending', items: mk(trending.rows) },
      { key: 'latest', title: 'Latest', items: mk(latest.rows) },
      { key: 'hot', title: 'Hot', items: mk(hot.rows) },
      ...LANGUAGES.map((l, i) => ({ key: `lang_${l.toLowerCase()}`, title: l, items: mk(langs[i]!.rows) })),
    ];
    return { sections: sections.filter((s) => s.items.length > 0) };
  }

  async videoDetail(userId: string, id: string, type: 'video' | 'bts' = 'video') {
    const r = await this.db.query(`select * from ${TABLE[type]} where id = $1 and status = 'published'`, [id]);
    const row = r.rows[0];
    if (!row) throw notFound(type === 'bts' ? 'bts_not_found' : 'video_not_found');
    const v = await this.viewer(userId);
    const [liked, listed, prog, likes] = await Promise.all([
      this.db.query(`select 1 from likes where user_id = $1 and item_type = $3 and item_id = $2`, [userId, id, type]),
      this.db.query(`select 1 from my_list where user_id = $1 and item_type = $3 and item_id = $2`, [userId, id, type]),
      this.db.query(`select position_sec from watch_progress where user_id = $1 and item_type = $3 and item_id = $2`, [userId, id, type]),
      this.db.query(`select count(*)::int as n from likes where item_type = $2 and item_id = $1`, [id, type]),
    ]);
    const access = canAccess(v.plan, v.purchased.has(`${type}:${id}`), type, row.is_paid);
    return {
      ...this.card(v, type, row),
      description: row.description as string,
      category: (row.category as string | undefined) ?? '',
      views: row.views as number,
      likes: likes.rows[0]!.n as number,
      liked: (liked.rowCount ?? 0) > 0,
      inMyList: (listed.rowCount ?? 0) > 0,
      progressSec: (prog.rows[0]?.position_sec as number | undefined) ?? 0,
      access,
    };
  }

  /** Playback is the security gate: a signed, expiring link is returned only if the user may watch. */
  async playback(userId: string, type: 'video' | 'bts', id: string) {
    const r = await this.db.query(`select id, is_paid, video_key, status from ${TABLE[type]} where id = $1`, [id]);
    const row = r.rows[0];
    if (!row || row.status !== 'published') throw notFound('not_found');
    const v = await this.viewer(userId);
    const access = canAccess(v.plan, v.purchased.has(`${type}:${id}`), type, row.is_paid);
    if (!access.allowed) throw forbidden('payment_required', 'Subscribe or purchase to watch this', { reason: access.reason });
    if (!row.video_key) throw notFound('media_missing', 'Video file is not available yet');
    const signed = this.storage.signedUrl('GET', row.video_key, 4 * 3600);
    await this.db.query(`update ${TABLE[type]} set views = views + 1 where id = $1`, [id]);
    return { url: signed.url, expiresAt: signed.expiresAt };
  }

  private photoCard(v: Viewer, p: any) {
    const locked = this.locked(v, 'photo', p.id, p.is_paid);
    return {
      id: p.id as string,
      caption: p.caption as string,
      postedAs: p.posted_as as string,
      isPaid: p.is_paid as boolean,
      pricePaise: p.price_paise as number | null,
      locked,
      // A locked photo never exposes its full image. It gets only a tiny low-resolution teaser (blurred further by the app).
      imageUrl: locked ? null : this.thumb(p.image_key),
      previewUrl: locked ? this.thumb(p.preview_key) : null,
      rank: (p.top_rank as number | null) ?? null,
      likes: p.like_count as number,
      comments: p.comment_count as number,
      liked: p.liked as boolean,
      commentsEnabled: p.comments_enabled as boolean,
      createdAt: p.published_at as Date,
    };
  }

  private photoRows(userId: string, where: string, order: string, limit: number, offset = 0) {
    return this.db.query(
      `select p.*, (select count(*)::int from likes l where l.item_type = 'photo' and l.item_id = p.id) as like_count,
              (select count(*)::int from comments c where c.photo_id = p.id and c.deleted_at is null) as comment_count,
              exists(select 1 from likes l where l.item_type = 'photo' and l.item_id = p.id and l.user_id = $1) as liked
       from photos p where p.status = 'published' ${where}
       order by ${order} limit ${limit} offset ${offset}`,
      [userId],
    );
  }

  async photos(userId: string, tab: 'latest' | 'trending' | 'hot', page: number) {
    const col = FLAG_COL[tab];
    const v = await this.viewer(userId);
    const limit = 20;
    const r = await this.photoRows(userId, tab === 'latest' ? '' : `and p.${col}`, 'p.published_at desc', limit, (page - 1) * limit);
    return { items: r.rows.map((p) => this.photoCard(v, p)), page };
  }

  /** Photos landing: a ranked Top 10 row, then Hot, Trending and Latest rows. */
  async photosHome(userId: string) {
    const v = await this.viewer(userId);
    const [top, hot, trending, latest] = await Promise.all([
      this.photoRows(userId, 'and p.top_rank is not null', 'p.top_rank asc', 10),
      this.photoRows(userId, 'and p.flag_hot', 'p.published_at desc', ROW_LIMIT),
      this.photoRows(userId, 'and p.flag_trending', 'p.published_at desc', ROW_LIMIT),
      this.photoRows(userId, '', 'p.published_at desc', ROW_LIMIT),
    ]);
    const mk = (r: { rows: any[] }) => r.rows.map((p) => this.photoCard(v, p));
    const sections = [
      { key: 'top10', title: 'Top 10 photos', items: mk(top) },
      { key: 'hot', title: 'Hot', items: mk(hot) },
      { key: 'trending', title: 'Trending', items: mk(trending) },
      { key: 'latest', title: 'Latest', items: mk(latest) },
    ];
    return { sections: sections.filter((s) => s.items.length > 0) };
  }

  async bts(userId: string, tab: 'latest' | 'trending' | 'hot') {
    const v = await this.viewer(userId);
    const r = await this.db.query(`select * from bts where status = 'published' ${tab === 'latest' ? '' : `and ${FLAG_COL[tab]}`} order by published_at desc limit 40`);
    return { items: r.rows.map((x) => this.card(v, 'bts', x)) };
  }

  /** BTS landing: a ranked Top 10 row, then Hot, Trending and Latest rows. */
  async btsHome(userId: string) {
    const v = await this.viewer(userId);
    const q = (where: string, order: string, limit: number) => this.db.query(`select * from bts where status = 'published' ${where} order by ${order} limit ${limit}`);
    const [top, hot, trending, latest] = await Promise.all([
      q('and top_rank is not null', 'top_rank asc', 10),
      q('and flag_hot', 'published_at desc', ROW_LIMIT),
      q('and flag_trending', 'published_at desc', ROW_LIMIT),
      q('', 'published_at desc', ROW_LIMIT),
    ]);
    const mk = (r: { rows: any[] }) => r.rows.map((x) => this.card(v, 'bts', x));
    const sections = [
      { key: 'top10', title: 'Top 10 behind the scenes', items: mk(top) },
      { key: 'hot', title: 'Hot', items: mk(hot) },
      { key: 'trending', title: 'Trending', items: mk(trending) },
      { key: 'latest', title: 'Latest', items: mk(latest) },
    ];
    return { sections: sections.filter((s) => s.items.length > 0) };
  }

  private async existsPublished(type: ItemType, id: string) {
    const r = await this.db.query(`select 1 from ${TABLE[type]} where id = $1 and status = 'published'`, [id]);
    if (!r.rowCount) throw notFound('not_found');
  }

  async setLike(userId: string, type: ItemType, id: string, on: boolean) {
    await this.existsPublished(type, id);
    if (on) await this.db.query('insert into likes (user_id, item_type, item_id) values ($1, $2, $3) on conflict do nothing', [userId, type, id]);
    else await this.db.query('delete from likes where user_id = $1 and item_type = $2 and item_id = $3', [userId, type, id]);
    const n = await this.db.query('select count(*)::int as n from likes where item_type = $1 and item_id = $2', [type, id]);
    return { liked: on, likes: n.rows[0]!.n as number };
  }

  async setMyList(userId: string, type: ItemType, id: string, on: boolean) {
    await this.existsPublished(type, id);
    if (on) await this.db.query('insert into my_list (user_id, item_type, item_id) values ($1, $2, $3) on conflict do nothing', [userId, type, id]);
    else await this.db.query('delete from my_list where user_id = $1 and item_type = $2 and item_id = $3', [userId, type, id]);
    return { inMyList: on };
  }

  async myList(userId: string) {
    const v = await this.viewer(userId);
    const out: unknown[] = [];
    for (const type of ['video', 'bts'] as const) {
      const r = await this.db.query(`select t.* from my_list m join ${TABLE[type]} t on t.id = m.item_id where m.user_id = $1 and m.item_type = $2 and t.status = 'published' order by m.created_at desc`, [userId, type]);
      out.push(...r.rows.map((x) => this.card(v, type, x)));
    }
    return { items: out };
  }

  async likedItems(userId: string) {
    const v = await this.viewer(userId);
    const out: unknown[] = [];
    for (const type of ['video', 'bts'] as const) {
      const r = await this.db.query(`select t.* from likes l join ${TABLE[type]} t on t.id = l.item_id where l.user_id = $1 and l.item_type = $2 and t.status = 'published' order by l.created_at desc`, [userId, type]);
      out.push(...r.rows.map((x) => this.card(v, type, x)));
    }
    return { items: out };
  }

  async saveProgress(userId: string, type: 'video' | 'bts', id: string, positionSec: number, durationSec: number) {
    if (positionSec > durationSec) throw badRequest('invalid_progress');
    await this.existsPublished(type, id);
    await this.db.query(
      `insert into watch_progress (user_id, item_type, item_id, position_sec, duration_sec) values ($1, $2, $3, $4, $5)
       on conflict (user_id, item_type, item_id) do update set position_sec = $4, duration_sec = $5, updated_at = now()`,
      [userId, type, id, positionSec, durationSec],
    );
  }

  async listComments(photoId: string) {
    const r = await this.db.query(
      `select c.id, c.body, c.created_at, u.name from comments c join users u on u.id = c.user_id
       where c.photo_id = $1 and c.deleted_at is null order by c.created_at desc limit 100`,
      [photoId],
    );
    return { items: r.rows.map((c) => ({ id: c.id as string, body: c.body as string, createdAt: c.created_at as Date, userName: (c.name as string) || 'User' })) };
  }

  async addComment(userId: string, photoId: string, body: string) {
    const p = await this.db.query(`select comments_enabled, is_paid, status from photos where id = $1`, [photoId]);
    const photo = p.rows[0];
    if (!photo || photo.status !== 'published') throw notFound('not_found');
    if (!photo.comments_enabled) throw forbidden('comments_disabled', 'Comments are turned off for this post');
    const v = await this.viewer(userId);
    if (this.locked(v, 'photo', photoId, photo.is_paid)) throw forbidden('payment_required', 'Unlock this photo to comment');
    const r = await this.db.query('insert into comments (user_id, photo_id, body) values ($1, $2, $3) returning id, created_at', [userId, photoId, body.trim()]);
    return { id: r.rows[0]!.id as string, createdAt: r.rows[0]!.created_at as Date };
  }

  async deleteOwnComment(userId: string, commentId: string) {
    const r = await this.db.query('update comments set deleted_at = now() where id = $1 and user_id = $2 and deleted_at is null', [commentId, userId]);
    if (!r.rowCount) throw notFound('not_found');
  }
}
