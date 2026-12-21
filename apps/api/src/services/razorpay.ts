import { randomBytes } from 'node:crypto';
import type { Config } from '../config.js';

export interface RazorpayClient {
  createOrder(i: { amountPaise: number; receipt: string; notes: Record<string, string> }): Promise<{ id: string }>;
}

export class RealRazorpay implements RazorpayClient {
  constructor(private keyId: string, private keySecret: string) {}
  async createOrder(i: { amountPaise: number; receipt: string; notes: Record<string, string> }) {
    const res = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Basic ' + Buffer.from(`${this.keyId}:${this.keySecret}`).toString('base64') },
      body: JSON.stringify({ amount: i.amountPaise, currency: 'INR', receipt: i.receipt, notes: i.notes }),
    });
    if (!res.ok) throw new Error(`Razorpay order failed with ${res.status}`);
    const j = (await res.json()) as { id: string };
    return { id: j.id };
  }
}

/** Used when no Razorpay keys are configured (local dev and tests). */
export class FakeRazorpay implements RazorpayClient {
  async createOrder() {
    return { id: 'order_fake_' + randomBytes(8).toString('hex') };
  }
}

export function createRazorpay(cfg: Config): RazorpayClient {
  return cfg.RAZORPAY_KEY_ID && cfg.RAZORPAY_KEY_SECRET ? new RealRazorpay(cfg.RAZORPAY_KEY_ID, cfg.RAZORPAY_KEY_SECRET) : new FakeRazorpay();
}
