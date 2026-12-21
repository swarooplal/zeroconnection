import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth';
import { useLoad } from '../components/hooks';
import { Confirm, ErrorBox, Field, Loading } from '../components/ui';
import { dateOnly, dateTime, fromLocalInput, rupees, toLocalInput } from '../format';

interface Detail {
  user: { id: string; mobile: string | null; email: string | null; name: string; status: string; language: string; created_at: string };
  subscriptions: { id: string; plan_id: string; starts_at: string; ends_at: string; status: string }[];
  payments: { id: string; amount_paise: number; method: string | null; status: string; purpose: string; created_at: string; paid_at: string | null }[];
}

export default function UserDetail() {
  const { id = '' } = useParams();
  const { can } = useAuth();
  const { data, error, loading, reload } = useLoad(() => api<Detail>('GET', `/admin/users/${id}`), [id]);
  const [name, setName] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [plan, setPlan] = useState<'A' | 'B' | 'C'>('A');
  const [from, setFrom] = useState(() => toLocalInput(new Date().toISOString()));
  const [to, setTo] = useState(() => toLocalInput(new Date(Date.now() + 30 * 864e5).toISOString()));
  const [edit, setEdit] = useState<{ id: string; from: string; to: string } | null>(null);
  useEffect(() => { if (data) setName(data.user.name); }, [data]);

  const editable = can('users');
  async function run(fn: () => Promise<unknown>, ok: string) {
    setBusy(true); setErr(null); setMsg('');
    try { await fn(); setMsg(ok); reload(); } catch (e) { setErr(e); } finally { setBusy(false); }
  }

  if (loading && !data) return <Loading />;
  if (!data) return <ErrorBox error={error} />;
  const { user } = data;
  const blocked = user.status === 'blocked';
  return (
    <>
      <div className="head"><div><Link to="/users" className="muted small">← Users</Link><h1>{user.name || user.mobile || user.email}</h1></div>
        <span className={`pill ${blocked ? 'bad' : 'ok'}`}>{user.status}</span></div>
      {msg && <div className="ok-msg" role="status">{msg}</div>}
      <ErrorBox error={err} />
      <div className="grid two">
        <div className="card">
          <h2>Profile</h2>
          <Field label="Name"><input type="text" value={name} onChange={(e) => setName(e.target.value)} disabled={!editable} maxLength={80} /></Field>
          <p className="muted small">Mobile: {user.mobile ?? '—'} · Email: {user.email ?? '—'} · Joined {dateOnly(user.created_at)}</p>
          {editable && (
            <div className="row">
              <button className="btn" disabled={busy || !name.trim() || name === user.name} onClick={() => run(() => api('PATCH', `/admin/users/${id}`, { name: name.trim() }), 'Saved')}>Save</button>
              {blocked
                ? <button className="btn secondary" disabled={busy} onClick={() => run(() => api('PATCH', `/admin/users/${id}`, { status: 'active' }), 'User unblocked')}>Unblock</button>
                : <button className="btn danger" disabled={busy} onClick={() => setConfirmBlock(true)}>Block user</button>}
            </div>
          )}
        </div>
        <div className="card">
          <h2>Give a subscription</h2>
          {editable ? (
            <>
              <Field label="Plan"><select value={plan} onChange={(e) => setPlan(e.target.value as 'A' | 'B' | 'C')}><option value="A">Plan A</option><option value="B">Plan B</option><option value="C">Plan C</option></select></Field>
              <div className="row"><Field label="Starts"><input type="datetime-local" value={from} onChange={(e) => setFrom(e.target.value)} /></Field><Field label="Ends"><input type="datetime-local" value={to} onChange={(e) => setTo(e.target.value)} /></Field></div>
              <button className="btn" disabled={busy || !from || !to || new Date(to) <= new Date(from)} onClick={() => run(() => api('POST', `/admin/users/${id}/subscriptions`, { planId: plan, startsAt: fromLocalInput(from), endsAt: fromLocalInput(to) }), 'Subscription added')}>Add subscription</button>
              {from && to && new Date(to) <= new Date(from) && <p className="small" style={{ color: 'var(--bad)' }}>End must be after start.</p>}
            </>
          ) : <p className="muted">You do not have permission to change subscriptions.</p>}
        </div>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <h2>Subscriptions</h2>
        {data.subscriptions.length === 0 ? <div className="empty">No subscriptions</div> : (
          <table><thead><tr><th>Plan</th><th>Starts</th><th>Ends</th><th>State</th><th /></tr></thead><tbody>
            {data.subscriptions.map((s) => {
              const now = Date.now(); const live = new Date(s.starts_at).getTime() <= now && new Date(s.ends_at).getTime() > now;
              const ending = edit?.id === s.id;
              return (
                <tr key={s.id}>
                  <td><span className="pill dark">{s.plan_id}</span></td>
                  <td>{ending ? <input type="datetime-local" value={edit!.from} onChange={(e) => setEdit({ ...edit!, from: e.target.value })} /> : dateTime(s.starts_at)}</td>
                  <td>{ending ? <input type="datetime-local" value={edit!.to} onChange={(e) => setEdit({ ...edit!, to: e.target.value })} /> : dateTime(s.ends_at)}</td>
                  <td>{live ? <span className="pill ok">Active</span> : new Date(s.ends_at).getTime() <= now ? <span className="pill">Ended</span> : <span className="pill warn">Upcoming</span>}</td>
                  <td>{editable && (ending
                    ? <div className="row"><button className="btn small" disabled={busy || new Date(edit!.to) <= new Date(edit!.from)} onClick={() => run(async () => { await api('PATCH', `/admin/subscriptions/${s.id}`, { startsAt: fromLocalInput(edit!.from), endsAt: fromLocalInput(edit!.to) }); setEdit(null); }, 'Dates updated')}>Save</button><button className="btn secondary small" onClick={() => setEdit(null)}>Cancel</button></div>
                    : <button className="btn secondary small" onClick={() => setEdit({ id: s.id, from: toLocalInput(s.starts_at), to: toLocalInput(s.ends_at) })}>Edit dates</button>)}</td>
                </tr>
              );
            })}
          </tbody></table>
        )}
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <h2>Payments</h2>
        {data.payments.length === 0 ? <div className="empty">No payments</div> : (
          <table><thead><tr><th>Date</th><th>Type</th><th>Method</th><th>Status</th><th style={{ textAlign: 'right' }}>Amount</th></tr></thead><tbody>
            {data.payments.map((p) => <tr key={p.id}><td>{dateTime(p.paid_at ?? p.created_at)}</td><td>{p.purpose === 'plan' ? 'Plan' : 'Single item'}</td><td>{p.method ?? '—'}</td><td><span className={`pill ${p.status === 'paid' ? 'ok' : p.status === 'failed' ? 'bad' : ''}`}>{p.status}</span></td><td style={{ textAlign: 'right' }}>{rupees(p.amount_paise)}</td></tr>)}
          </tbody></table>
        )}
      </div>
      {confirmBlock && <Confirm title="Block this user?" body="They will be signed out immediately and cannot sign in until you unblock them." confirmLabel="Block user" busy={busy}
        onCancel={() => setConfirmBlock(false)} onConfirm={async () => { await run(() => api('PATCH', `/admin/users/${id}`, { status: 'blocked' }), 'User blocked'); setConfirmBlock(false); }} />}
    </>
  );
}
