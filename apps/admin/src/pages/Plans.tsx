import { useEffect, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../auth';
import { useLoad } from '../components/hooks';
import { ErrorBox, Field, Loading } from '../components/ui';
import { paiseToRupeeInput, rupeesToPaise } from '../format';

interface Plan { id: 'A' | 'B' | 'C'; name: string; price_paise: number; validity_days: number; includes_videos: boolean; includes_photos: boolean; includes_bts: boolean; active: boolean }
const INCLUDES: Record<string, string> = { A: 'Videos', B: 'Videos + Photos', C: 'Videos + Photos + BTS' };

function PlanCard({ plan, canEdit, onSaved }: { plan: Plan; canEdit: boolean; onSaved: () => void }) {
  const [name, setName] = useState(plan.name);
  const [price, setPrice] = useState(paiseToRupeeInput(plan.price_paise));
  const [days, setDays] = useState(String(plan.validity_days));
  const [active, setActive] = useState(plan.active);
  const [err, setErr] = useState<unknown>(null);
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setName(plan.name); setPrice(paiseToRupeeInput(plan.price_paise)); setDays(String(plan.validity_days)); setActive(plan.active); }, [plan]);
  const paise = rupeesToPaise(price);
  const d = Number(days);
  const valid = name.trim().length > 0 && paise !== null && Number.isInteger(d) && d >= 1 && d <= 3650;
  async function save() {
    setBusy(true); setErr(null); setOk(false);
    try { await api('PATCH', `/admin/plans/${plan.id}`, { name: name.trim(), pricePaise: paise, validityDays: d, active }); setOk(true); onSaved(); } catch (e) { setErr(e); } finally { setBusy(false); }
  }
  return (
    <div className="card" aria-label={`Plan ${plan.id}`}>
      <h2>Plan {plan.id} <span className="muted small">· {INCLUDES[plan.id]}</span></h2>
      <ErrorBox error={err} />{ok && <div className="ok-msg" role="status">Saved</div>}
      <Field label="Name"><input type="text" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} disabled={!canEdit} /></Field>
      <div className="row"><Field label="Price (₹)"><input type="text" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} disabled={!canEdit} aria-invalid={paise === null} /></Field>
        <Field label="Valid for (days)"><input type="number" min={1} max={3650} value={days} onChange={(e) => setDays(e.target.value)} disabled={!canEdit} /></Field></div>
      <label className="toggle"><span>Available to buy</span><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} disabled={!canEdit} /></label>
      {canEdit && <button className="btn" style={{ marginTop: 12 }} disabled={busy || !valid} onClick={save}>Save plan</button>}
      {!valid && canEdit && <p className="small" style={{ color: 'var(--bad)' }}>Price must be ₹1 – ₹1,00,000 and days 1 – 3650.</p>}
    </div>
  );
}

export default function Plans() {
  const { can } = useAuth();
  const { data, error, loading, reload } = useLoad(() => api<{ items: Plan[] }>('GET', '/admin/plans'), []);
  return (
    <>
      <div className="head"><h1>Subscriptions</h1></div>
      <p className="muted">Plan A gives videos, Plan B adds photos, Plan C adds BTS. Customers on a lower plan can still buy a single paid photo or BTS item. Price changes apply to new purchases only.</p>
      <ErrorBox error={error} />
      {loading && !data ? <Loading /> : <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))' }}>{data?.items.map((p) => <PlanCard key={p.id} plan={p} canEdit={can('plans')} onSaved={reload} />)}</div>}
      {!can('plans') && <p className="muted small" style={{ marginTop: 12 }}>Only the owner can change plans.</p>}
    </>
  );
}
