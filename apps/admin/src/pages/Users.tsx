import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '@zc/ui';
import { api } from '../api';
import { useAuth } from '../auth';
import { useDebounced, useLoad } from '../components/hooks';
import { ErrorBox, Field, Loading, Pager } from '../components/ui';
import { dateOnly } from '../format';

interface PlanLite { id: 'A' | 'B' | 'C'; name: string; validity_days: number; active: boolean }
interface U { id: string; mobile: string | null; email: string | null; name: string; status: string; created_at: string; sub: string | null; last_sub: string | null }
type Filter = 'all' | 'active' | 'expired' | 'blocked';
const FILTERS: [Filter, string][] = [['all', 'All'], ['active', 'Active'], ['expired', 'Expired'], ['blocked', 'Blocked']];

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
  const [limit, setLimit] = useState(25);
  const [filter, setFilter] = useState<Filter>('all');
  const q = useDebounced(search.trim());
  const { data, error, loading, reload } = useLoad(() => api<{ items: U[]; total: number }>('GET', `/admin/users?search=${encodeURIComponent(q)}&page=${page}&filter=${filter}`), [q, page, filter, limit]);
  return (
    <>
      <div className="head">
        <h1>Users</h1>
        {can('users') && <button className="btn" onClick={() => setAdding(true)}>Add user</button>}
      </div>
      <div className="toolbar">
        <div className="searchbox"><Icon name="search" size={18} /><input type="search" placeholder="Search by name, mobile or email" aria-label="Search users" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} /></div>
        <div className="chips" role="group" aria-label="Filter users">
          {FILTERS.map(([k, label]) => <button key={k} className={`chip${filter === k ? ' on' : ''}`} aria-pressed={filter === k} onClick={() => { setFilter(k); setPage(1); }}>{label}</button>)}
        </div>
      </div>
      <ErrorBox error={error} />
      <div className="card flush tablewrap">
        {loading && !data ? <Loading /> : !data?.items.length ? <div className="empty">No users found</div> : (
          <table>
            <thead><tr><th>Name</th><th>Mobile / Email</th><th>Plan</th><th>Subscription dates</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>{data.items.map((u) => {
              const [plan, ends, starts] = (u.sub ?? u.last_sub ?? '').split('|');
              const active = !!u.sub;
              const state = u.status === 'blocked' ? ['Blocked', 'pill'] : active ? ['Active', 'pill ok'] : u.last_sub ? ['Expired', 'pill outline'] : ['Free', 'pill outline'];
              return (
                <tr key={u.id}>
                  <td><strong style={{ fontWeight: 500 }}>{u.name || '—'}</strong></td><td>{u.mobile ?? u.email}</td>
                  <td>{plan || <span className="muted">—</span>}</td>
                  <td className="muted">{plan ? `${dateOnly(starts)} to ${dateOnly(ends)}` : 'No subscription'}</td>
                  <td><span className={state[1]}>{state[0]}</span></td>
                  <td><Link className="iconbtn" to={`/users/${u.id}`} aria-label={`View ${u.name || 'user'}`} title="View / edit"><Icon name="pencil" size={18} /></Link></td>
                </tr>
              );
            })}</tbody>
          </table>
        )}
      </div>
      <Pager page={page} total={data?.total ?? 0} limit={limit} onPage={setPage} onLimit={(n) => { setLimit(n); setPage(1); }} />
      {adding && <AddUser onClose={() => setAdding(false)} onDone={() => { setAdding(false); reload(); }} />}
    </>
  );
}
