import { Icon, type IconName } from '@zc/ui';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, errorText } from '../api';
import { useAuth } from '../auth';
import { rupees } from '../format';
import { useLoad } from '../hooks';
import type { Plan } from '../types';

interface Order { orderId: string; amountPaise: number; currency: string; keyId: string }
type Method = 'upi' | 'card' | 'netbanking';
const METHODS: [Method, string, string, IconName][] = [['upi', 'UPI', 'GPay, PhonePe, Paytm', 'smartphone'], ['card', 'Card', 'Credit or debit card', 'card'], ['netbanking', 'Netbanking', 'All major banks', 'file']];

function loadRazorpay(): Promise<any> {
  const w = window as any;
  if (w.Razorpay) return Promise.resolve(w.Razorpay);
  return new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => ok(w.Razorpay); s.onerror = () => no(new Error('Could not load the payment window. Check your connection and try again.'));
    document.head.appendChild(s);
  });
}

export default function Checkout() {
  const [q, setQ] = useSearchParams();
  const nav = useNavigate();
  const { me, reload } = useAuth();
  const planId = q.get('plan');
  const item = q.get('item'); // "photo:<id>" or "bts:<id>" or "video:<id>"
  const itemName = q.get('name') || 'Single item';
  const plans = useLoad(() => api<{ items: Plan[] }>('GET', '/v1/plans'), []);
  const [method, setMethod] = useState<Method>('upi');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [devOrder, setDevOrder] = useState<Order | null>(null);
  const plan = plans.data?.items.find((p) => p.id === planId);
  useEffect(() => { setErr(''); }, [method]);

  async function finish(orderId: string, status: { status: string }) {
    if (status.status !== 'paid') throw new Error('Payment is still pending. If money was deducted it will be applied shortly.');
    await reload();
    nav(`/payment-success?${planId ? 'plan=' + planId : 'item=1'}`, { replace: true });
    void orderId;
  }

  async function pay() {
    setBusy(true); setErr('');
    try {
      const [type, itemId] = item ? item.split(':') : [];
      const order = planId ? await api<Order>('POST', '/v1/payments/plan-order', { planId }) : await api<Order>('POST', '/v1/payments/item-order', { type, itemId });
      if (!order.keyId) { setDevOrder(order); setBusy(false); return; } // no Razorpay keys on this server: local test mode
      const Razorpay = await loadRazorpay();
      const rz = new Razorpay({
        key: order.keyId, order_id: order.orderId, amount: order.amountPaise, currency: order.currency, name: 'ZeroConnection',
        description: plan ? plan.name : itemName,
        prefill: { contact: me?.user.mobile ?? undefined, email: me?.user.email ?? undefined },
        method: { upi: method === 'upi', card: method === 'card', netbanking: method === 'netbanking', wallet: false, emi: false, paylater: false },
        theme: { color: '#171A20' },
        modal: { ondismiss: () => setBusy(false) },
        handler: async (r: { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string }) => {
          try { await finish(order.orderId, await api('POST', '/v1/payments/confirm', { orderId: r.razorpay_order_id, paymentId: r.razorpay_payment_id, signature: r.razorpay_signature })); }
          catch (e) { setErr(errorText(e)); setBusy(false); }
        },
      });
      rz.on?.('payment.failed', (r: any) => { setErr(r?.error?.description ?? 'Payment failed. You were not charged.'); setBusy(false); });
      rz.open();
      return; // keep busy until the window reports back
    } catch (e) { setErr(errorText(e)); }
    setBusy(false);
  }

  async function devPay() {
    if (!devOrder) return;
    setBusy(true); setErr('');
    try { await finish(devOrder.orderId, await api('POST', '/v1/payments/dev-complete', { orderId: devOrder.orderId })); }
    catch (e) { setErr(errorText(e)); setBusy(false); }
  }

  if (!planId && !item) return <div className="wrap page"><div className="empty">Nothing to pay for. <Link to="/plans" style={{ textDecoration: 'underline' }}>See plans</Link></div></div>;
  const amount = plan?.price_paise;
  return (
    <div className="wrap page">
      <div className="narrow"><h1>Checkout</h1></div>
      <div className="checkout">
        <div>
          {err && <div className="err" role="alert">{err}</div>}
          {planId && plans.data && (
            <>
              <div className="eyebrow">Your plan</div>
              {plans.data.items.map((p) => (
                <button key={p.id} className={`opt${planId === p.id ? ' sel' : ''}`} aria-pressed={planId === p.id} disabled={busy} onClick={() => { setDevOrder(null); setQ({ plan: p.id }, { replace: true }); }}>
                  <b>{p.name} · {rupees(p.price_paise)}</b>
                  <span>{['Videos', p.includes_photos && 'Photos', p.includes_bts && 'BTS'].filter(Boolean).join(' + ')} · {p.validity_days} days</span>
                </button>
              ))}
              <div style={{ height: 12 }} />
            </>
          )}
          <div className="eyebrow">Pay with</div>
          {METHODS.map(([k, label, hint, icon]) => (
            <button key={k} className={`opt pay${method === k ? ' sel' : ''}`} onClick={() => setMethod(k)} aria-pressed={method === k}><Icon name={icon} size={20} /><span style={{ display: 'block' }}><b>{label}</b><span>{hint}</span></span></button>
          ))}
        </div>
        <div className="summary">
          <h2 style={{ marginBottom: 12 }}>Order summary</h2>
          <div className="line"><span>{plan ? plan.name : itemName}</span><b>{amount ? rupees(amount) : item ? 'Single item' : '…'}</b></div>
          {plan && <div className="line"><span>Validity</span><b>{plan.validity_days} days</b></div>}
          {amount ? <div className="line"><span>Total</span><b>{rupees(amount)}</b></div> : null}
          {devOrder ? (
            <div style={{ marginTop: 12 }}>
              <div className="info">Test mode: this server has no Razorpay keys yet, so no real payment is taken ({rupees(devOrder.amountPaise)}).</div>
              <button className="btn block" onClick={devPay} disabled={busy}>{busy ? 'Working…' : 'Complete test payment'}</button>
            </div>
          ) : (
            <button className="btn block" style={{ marginTop: 12 }} onClick={pay} disabled={busy || (!!planId && !plan)}>{busy ? 'Opening payment…' : amount ? `Pay ${rupees(amount)}` : 'Pay'}</button>
          )}
          <p className="small muted center" style={{ margin: '12px 0 0' }}>Secured by Razorpay</p>
        </div>
      </div>
    </div>
  );
}
