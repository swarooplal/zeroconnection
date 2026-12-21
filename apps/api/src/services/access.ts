import type { Q } from '../db.js';
import { canAccess, type ActivePlan, type Access, type ItemType } from '../domain/entitlement.js';

export async function getActivePlan(q: Q, userId: string): Promise<(ActivePlan & { endsAt: Date; name: string }) | null> {
  const r = await q.query(
    `select p.id, p.name, p.includes_videos, p.includes_photos, p.includes_bts, s.ends_at
     from subscriptions s join plans p on p.id = s.plan_id
     where s.user_id = $1 and s.status = 'active' and s.starts_at <= now() and s.ends_at > now()
     order by s.ends_at desc limit 1`,
    [userId],
  );
  const row = r.rows[0];
  if (!row) return null;
  return { id: row.id, name: row.name, includesVideos: row.includes_videos, includesPhotos: row.includes_photos, includesBts: row.includes_bts, endsAt: row.ends_at };
}

export async function hasPurchased(q: Q, userId: string, type: ItemType, id: string): Promise<boolean> {
  const r = await q.query('select 1 from purchases where user_id = $1 and item_type = $2 and item_id = $3', [userId, type, id]);
  return (r.rowCount ?? 0) > 0;
}

export async function accessFor(q: Q, userId: string, type: ItemType, id: string, isPaid: boolean): Promise<Access> {
  if (!isPaid) return { allowed: true, reason: 'free' };
  const [plan, purchased] = await Promise.all([getActivePlan(q, userId), hasPurchased(q, userId, type, id)]);
  return canAccess(plan, purchased, type, isPaid);
}

export const TABLE: Record<ItemType, string> = { video: 'videos', photo: 'photos', bts: 'bts' };
