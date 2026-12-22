import type { Config } from '../config.js';
import { tx, type Db } from '../db.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import { hmacHex, safeEqual } from '../lib/crypto.js';
import type { RazorpayClient } from './razorpay.js';
import type { ItemType } from '../domain/entitlement.js';
import { TABLE, getActivePlan } from './access.js';

export class PaymentService {
  constructor(private db: Db, private cfg: Config, private rzp: RazorpayClient) {}

  /** Price is always read from the database. The client never sends an amount. */
  async createPlanOrder(userId: string, planId: string) {
    const p = await this.db.query<{ id: string; name: string; price_paise: number }>('select id, name, price_paise from plans where id = $1 and active', [planId]);
    const plan = p.rows[0];
    if (!plan) throw notFound('plan_not_found');
    const order = await this.rzp.createOrder({ amountPaise: plan.price_paise, receipt: `plan_${plan.id}_${Date.now()}`, notes: { userId, planId } });
    await this.db.query(
      `insert into payments (user_id, razorpay_order_id, amount_paise, purpose, plan_id) values ($1, $2, $3, 'plan', $4)`,
      [userId, order.id, plan.price_paise, plan.id],
    );
    return { orderId: order.id, amountPaise: plan.price_paise, currency: 'INR', keyId: this.cfg.RAZORPAY_KEY_ID, plan: { id: plan.id, name: plan.name } };
  }

  async createItemOrder(userId: string, type: ItemType, itemId: string) {
    const r = await this.db.query<{ is_paid: boolean; price_paise: number | null; status: string }>(
      `select is_paid, price_paise, status from ${TABLE[type]} where id = $1`,
      [itemId],
    );
    const item = r.rows[0];
    if (!item || item.status !== 'published') throw notFound('item_not_found');
    if (!item.is_paid || !item.price_paise) throw badRequest('item_is_free', 'This item is free');
    const own = await this.db.query('select 1 from purchases where user_id = $1 and item_type = $2 and item_id = $3', [userId, type, itemId]);
    if (own.rowCount) throw conflict('already_purchased', 'You already own this item');
    const order = await this.rzp.createOrder({ amountPaise: item.price_paise, receipt: `${type}_${Date.now()}`, notes: { userId, type, itemId } });
    await this.db.query(
      `insert into payments (user_id, razorpay_order_id, amount_paise, purpose, item_type, item_id) values ($1, $2, $3, 'item', $4, $5)`,
      [userId, order.id, item.price_paise, type, itemId],
    );
    return { orderId: order.id, amountPaise: item.price_paise, currency: 'INR', keyId: this.cfg.RAZORPAY_KEY_ID };
  }

  /** Razorpay checkout signature: HMAC_SHA256(order_id|payment_id, key_secret). */
  verifyCheckoutSignature(orderId: string, paymentId: string, signature: string): boolean {
    if (!this.cfg.RAZORPAY_KEY_SECRET) return false;
    return safeEqual(hmacHex(this.cfg.RAZORPAY_KEY_SECRET, `${orderId}|${paymentId}`), signature);
  }

  verifyWebhookSignature(rawBody: Buffer, signature: string): boolean {
    if (!this.cfg.RAZORPAY_WEBHOOK_SECRET) return false;
    return safeEqual(hmacHex(this.cfg.RAZORPAY_WEBHOOK_SECRET, rawBody), signature);
  }

  /** Called after the app's checkout returns. Uses the client signature so the user sees access immediately. */
  async confirmCheckout(userId: string, orderId: string, paymentId: string, signature: string) {
    if (!this.verifyCheckoutSignature(orderId, paymentId, signature)) throw badRequest('bad_signature', 'Payment could not be verified');
    const owner = await this.db.query('select user_id from payments where razorpay_order_id = $1', [orderId]);
    if (!owner.rows[0] || owner.rows[0].user_id !== userId) throw notFound('order_not_found');
    await this.markPaid(orderId, paymentId, null);
    return this.statusFor(orderId);
  }

  /** Local development only (no Razorpay secret, not production): completes an order without a real payment. */
  async devComplete(userId: string, orderId: string) {
    if (this.cfg.NODE_ENV === 'production' || this.cfg.RAZORPAY_KEY_SECRET) throw notFound('route_disabled');
    const owner = await this.db.query('select user_id from payments where razorpay_order_id = $1', [orderId]);
    if (!owner.rows[0] || owner.rows[0].user_id !== userId) throw notFound('order_not_found');
    await this.markPaid(orderId, 'pay_dev_' + orderId.slice(-8), 'test');
    return this.statusFor(orderId);
  }

  async statusFor(orderId: string) {
    const r = await this.db.query('select status, purpose, plan_id, item_type, item_id from payments where razorpay_order_id = $1', [orderId]);
    return r.rows[0] ?? null;
  }

  /**
   * Idempotent. Marks the payment paid and grants the plan/item exactly once,
   * even if both the checkout confirmation and the webhook arrive, or the webhook is retried.
   */
  async markPaid(orderId: string, paymentId: string, method: string | null) {
    return tx(this.db, async (c) => {
      const r = await c.query<{ id: string; user_id: string; status: string; purpose: string; plan_id: string | null; item_type: ItemType | null; item_id: string | null }>(
        'select id, user_id, status, purpose, plan_id, item_type, item_id from payments where razorpay_order_id = $1 for update',
        [orderId],
      );
      const p = r.rows[0];
      if (!p) throw notFound('order_not_found');
      if (p.status === 'paid') return { granted: false };

      await c.query(`update payments set status = 'paid', razorpay_payment_id = $2, method = coalesce($3, method), paid_at = now() where id = $1`, [p.id, paymentId, method]);

      if (p.purpose === 'plan' && p.plan_id) {
        const plan = (await c.query<{ validity_days: number }>('select validity_days from plans where id = $1', [p.plan_id])).rows[0]!;
        // Renewal stacks after the current active subscription instead of overlapping it.
        const cur = await getActivePlan(c, p.user_id);
        const start = cur ? cur.endsAt : new Date();
        await c.query(
          `insert into subscriptions (user_id, plan_id, starts_at, ends_at, payment_id) values ($1, $2, $3, $3::timestamptz + ($4 || ' days')::interval, $5)`,
          [p.user_id, p.plan_id, start, plan.validity_days, p.id],
        );
      } else if (p.item_type && p.item_id) {
        await c.query(`insert into purchases (user_id, item_type, item_id, payment_id) values ($1, $2, $3, $4) on conflict do nothing`, [p.user_id, p.item_type, p.item_id, p.id]);
      }
      return { granted: true };
    });
  }

  async markFailed(orderId: string) {
    await this.db.query(`update payments set status = 'failed' where razorpay_order_id = $1 and status = 'created'`, [orderId]);
  }

  /** Returns false if this event id was already processed. */
  async claimWebhookEvent(eventId: string): Promise<boolean> {
    const r = await this.db.query('insert into webhook_events (id) values ($1) on conflict do nothing', [eventId]);
    return (r.rowCount ?? 0) > 0;
  }
}
