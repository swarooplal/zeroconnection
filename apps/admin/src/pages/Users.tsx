import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth';
import { useDebounced, useLoad } from '../components/hooks';
import { ErrorBox, Field, Loading, Pager } from '../components/ui';
import { dateOnly } from '../format';

interface PlanLite { id: 'A' | 'B' | 'C'; name: string; validity_days: number; active: boolean }
interface U { id: string; mobile: string | null; email: string | null; name: string; status: string; created_at: string; sub: string | null }

function AddUser({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { data } = useLoad(() => api<{ items: PlanLite[] }>('GET', '/admin/plans'), []);
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [plan, setPlan] = useState('');
  const [days, setDays] = useState('30');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const d = Number(days);
  const valid = name.trim().length > 0 && (mobile.trim() || email.trim()) && (!plan || (Number.isInteger(d) && d >= 1 && d <= 3650));
  async function save() {
    setBusy(true); setErr(null);
    try {
      const body: Record<string, unknown> = { name: name.trim() };
      if (mobile.trim()) body.mobile = mobile.trim();
      if (email.trim()) body.email = email.trim();
      if (plan) { body.planId = plan; body.endsAt = new Date(Date.now() + d * 864e5).toISOString(); }
      await api('POST', '/admin/users', body);
      onDone();
    } catch (e) { setErr(e); } finally { setBusy(false); }
  }
  return (
    <div className="modal-bg" role="dialog" aria-modal="true" aria-label="Add user">
      <div className="modal">
        <h2>Add user</h2>
        <ErrorBox error={err} />
        <Field label="Name"><input type="text" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Mobile number"><input type="text" inputMode="tel" placeholder="98765 43210" value={mobile} onChange={(e) => setMobile(e.target.value)} /></Field>
        <Field label="Email (optional if mobile is given)"><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label="Plan">
          <select value={plan} onChange={(e) => setPlan(e.target.value)}>
            <option value="">No plan</option>
            {data?.items.filter((p) => p.active).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </Field>
        {plan && <Field label="Valid for (days)"><input type="text" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} /></Field>}
        <p className="muted small">The user signs in with this mobile (OTP) or email (Google) and gets the plan right away.</p>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button className="btn secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="btn" onClick={save} disabled={busy || !valid}>{busy ? 'Saving…' : 'Add user'}</button>
        </div>
      </div>
    </div>
  );
}

export default function Users() {
  const { can } = useAuth();
  const [adding, setAdding] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const q = useDebounced(search.trim());
  const { data, error, loading, reload } = useLoad(() => api<{ items: U[] }>('GET', `/admin/users?search=${encodeURIComponent(q)}&page=${page}`), [q, page]);
  return (
    <>
      <div className="head">
        <h1>Users</h1>
        <input type="search" placeholder="Search name, mobile or email" aria-label="Search users" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} style={{ maxWidth: 320 }} />
        {can('users') && <button className="btn" onClick={() => setAdding(true)}>Add user</button>}
      </div>
      <ErrorBox error={error} />
      <div className="card">
        {loading && !data ? <Loading /> : !data?.items.length ? <div className="empty">No users found</div> : (
          <table>
            <thead><tr><th>Name</th><th>Mobile / Email</th><th>Plan</th><th>Joined</th><th>Status</th><th /></tr></thead>
            <tbody>{data.items.map((u) => {
              const [plan, ends] = u.sub ? u.sub.split('|') : [null, null];
              return (
                <tr key={u.id}>
                  <td>{u.name || '—'}</td><td>{u.mobile ?? u.email}</td>
                  <td>{plan ? <><span className="pill dark">{plan}</span><span className="muted small">until {dateOnly(ends)}</span></> : <span className="muted">None</span>}</td>
                  <td>{dateOnly(u.created_at)}</td>
                  <td><span className={`pill ${u.status === 'active' ? 'ok' : 'bad'}`}>{u.status}</span></td>
                  <td><Link className="btn secondary small" to={`/users/${u.id}`}>View</Link></td>
                </tr>
              );
            })}</tbody>
          </table>
        )}
      </div>
      <Pager page={page} count={data?.items.length ?? 0} onPage={setPage} />
      {adding && <AddUser onClose={() => setAdding(false)} onDone={() => { setAdding(false); reload(); }} />}
    </>
  );
}
