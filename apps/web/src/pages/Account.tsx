import { Icon } from '@zc/ui';
import { useEffect, useState } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { api, errorText } from '../api';
import { useAuth } from '../auth';
import { Modal } from '../components/Modal';
import { MediaCard } from '../components/Media';
import { dateOnly, rupees } from '../format';
import { useLoad } from '../hooks';
import type { Card } from '../types';

const LANGS = ['English', 'Tamil', 'Malayalam', 'Hindi'];

function PlanCard() {
  const { me } = useAuth();
  const s = me?.subscription;
  return s
    ? <div className="plancard"><b>{s.planName}</b><span>Active until {dateOnly(s.endsAt)}</span></div>
    : <div className="plancard none"><b>No active plan</b><span><Link to="/plans" style={{ textDecoration: 'underline' }}>Choose a plan</Link></span></div>;
}

function Profile() {
  const { me, reload } = useAuth();
  const [name, setName] = useState(me?.user.name ?? '');
  const [lang, setLang] = useState(me?.user.language ?? 'English');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  useEffect(() => { if (me) { setName(me.user.name); setLang(me.user.language); } }, [me]);
  if (!me) return null;
  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setMsg(''); setErr('');
    try { await api('PATCH', '/v1/me', { name: name.trim(), language: lang }); await reload(); setMsg('Saved'); } catch (x) { setErr(errorText(x)); } finally { setBusy(false); }
  }
  return (
    <>
      <h1>Edit profile</h1>
      <div className="profile-grid">
        <form onSubmit={save}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 20, margin: '4px 0 24px' }}><span className="avatar lg">{(name || 'U').trim().charAt(0).toUpperCase()}</span></div>
          {err && <div className="err" role="alert">{err}</div>}{msg && <div className="okmsg" role="status">{msg}</div>}
          <label className="field"><span>Full name</span><input type="text" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></label>
          <label className="field"><span>Mobile number</span><input type="text" value={me.user.mobile ?? ''} readOnly aria-readonly="true" placeholder="Not added" /></label>
          <label className="field"><span>Email</span><input type="text" value={me.user.email ?? ''} readOnly aria-readonly="true" placeholder="Not added" /></label>
          <label className="field"><span>Preferred language</span><select value={lang} onChange={(e) => setLang(e.target.value)}>{LANGS.map((l) => <option key={l}>{l}</option>)}</select></label>
          <button className="btn block" disabled={busy || !name.trim()}>{busy ? 'Saving…' : 'Save changes'}</button>
        </form>
        <PlanCard />
      </div>
    </>
  );
}

function Items({ kind }: { kind: 'list' | 'likes' }) {
  const [tab, setTab] = useState(kind);
  const { data, error, loading } = useLoad(() => api<{ items: Card[] }>('GET', tab === 'list' ? '/v1/me/my-list' : '/v1/me/likes'), [tab]);
  const nav = useNavigate();
  return (
    <>
      <h1>My list and likes</h1>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'list'} className={tab === 'list' ? 'on' : ''} onClick={() => setTab('list')}>My list</button>
        <button role="tab" aria-selected={tab === 'likes'} className={tab === 'likes' ? 'on' : ''} onClick={() => setTab('likes')}>Likes</button>
      </div>
      {error && <div className="err" role="alert">{errorText(error)}</div>}
      {loading && !data && <div className="empty">Loading…</div>}
      {data && data.items.length === 0 && <div className="empty">{tab === 'list' ? 'Videos you add to My List show up here.' : 'Videos you like show up here.'}</div>}
      {data && data.items.length > 0 && <div className="grid">{data.items.map((i) => <MediaCard key={i.type + i.id} item={i} onOpen={i.type === 'video' ? undefined : () => nav('/bts')} />)}</div>}
    </>
  );
}

function Subscription() {
  const { me } = useAuth();
  const { data, error } = useLoad(() => api<{ items: { id: string; amount_paise: number; purpose: string; plan_id: string | null; item_type: string | null; paid_at: string }[] }>('GET', '/v1/me/payments'), []);
  return (
    <>
      <h1>My subscription</h1>
      <div className="profile-grid" style={{ gridTemplateColumns: 'minmax(0, 420px)' }}>
        <PlanCard />
        <Link className="btn" to="/plans">{me?.subscription ? 'Renew or change plan' : 'Choose a plan'}</Link>
      </div>
      <h2 style={{ margin: '32px 0 8px' }}>Payments</h2>
      {error && <div className="err" role="alert">{errorText(error)}</div>}
      {data && data.items.length === 0 && <p className="muted">No payments yet.</p>}
      {data && data.items.length > 0 && (
        <table className="table"><thead><tr><th>Date</th><th>For</th><th style={{ textAlign: 'right' }}>Amount</th></tr></thead>
          <tbody>{data.items.map((p) => <tr key={p.id}><td>{dateOnly(p.paid_at)}</td><td>{p.purpose === 'plan' ? `Plan ${p.plan_id}` : `Single ${p.item_type}`}</td><td style={{ textAlign: 'right' }}>{rupees(p.amount_paise)}</td></tr>)}</tbody></table>
      )}
    </>
  );
}

function Settings() {
  const { logout } = useAuth();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  async function remove() {
    setBusy(true); setErr('');
    try { await api('DELETE', '/v1/me'); await logout(); } catch (e) { setErr(errorText(e)); setBusy(false); }
  }
  return (
    <>
      <h1>Settings</h1>
      <div style={{ maxWidth: 520, marginTop: 24 }}>
        <div className="info">Your account works on one device at a time. Signing in on a new device signs you out here.</div>
        <button className="btn secondary block" onClick={logout}><Icon name="logout" size={18} />Sign out of this device</button>
        <h2 style={{ margin: '32px 0 8px' }}>Delete account</h2>
        <p className="muted" style={{ marginTop: 0 }}>Removes your profile and signs you out everywhere. Payment records are kept for accounting.</p>
        {err && <div className="err" role="alert">{err}</div>}
        <button className="btn danger" onClick={() => setConfirm(true)}>Delete my account</button>
      </div>
      {confirm && (
        <Modal title="Delete your account?" onClose={() => setConfirm(false)}>
          <p>This cannot be undone. Any remaining subscription time is lost.</p>
          <button className="btn danger block" onClick={remove} disabled={busy}>{busy ? 'Deleting…' : 'Yes, delete my account'}</button>
          <button className="btn soft block" style={{ marginTop: 10 }} onClick={() => setConfirm(false)} disabled={busy}>Cancel</button>
        </Modal>
      )}
    </>
  );
}

function Terms() {
  return (
    <>
      <h1>Terms and conditions</h1>
      <div className="muted" style={{ maxWidth: 640, marginTop: 16 }}>
        <p>Placeholder text. Replace this page with your final Terms of Service and Privacy Policy before launch.</p>
        <p>Subscriptions give access on one device at a time. Paid single items stay on your account once bought.</p>
      </div>
    </>
  );
}

const MENU: [string, string][] = [['/account/profile', 'My profile'], ['/account/likes', 'Likes'], ['/account/list', 'My list'], ['/account/subscription', 'My subscription'], ['/account/settings', 'Settings'], ['/account/terms', 'Terms and conditions']];

function MenuHeader() {
  const { me } = useAuth();
  const n = me?.user.name || me?.user.mobile || me?.user.email || 'You';
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 20 }}>
      <span className="avatar lg" style={{ width: 56, height: 56, fontSize: 20 }}>{(me?.user.name || me?.user.email || 'U').trim().charAt(0).toUpperCase()}</span>
      <div><b style={{ fontWeight: 500, fontSize: 18 }}>{me?.user.name || 'Welcome'}</b><div className="muted small">{me?.user.mobile ?? me?.user.email}</div></div>
    </div>
  );
}

export default function Account() {
  const { logout } = useAuth();
  const desktop = typeof window !== 'undefined' && window.matchMedia?.('(min-width: 900px)').matches;
  const { pathname } = useLocation();
  const atMenu = pathname === '/account' || pathname === '/account/';
  return (
    <div className="wrap page">
      <div className={`account ${atMenu ? 'menu' : 'sub'}`}>
        {atMenu && <div className="only-menu-mobile"><MenuHeader /></div>}
        <nav className="sidemenu" aria-label="Account">
          {MENU.map(([to, label]) => <NavLink key={to} to={to} className={({ isActive }) => isActive ? 'on' : ''}>{label}<span className="only-mobile-chev"><Icon name="chevron-right" size={16} /></span></NavLink>)}
          <button onClick={logout}>Sign out</button>
        </nav>
        <div className="content">
          {!atMenu && <Link to="/account" className="backlink"><Icon name="arrow-left" size={16} />Profile</Link>}
          <Routes>
            <Route path="profile" element={<Profile />} />
            <Route path="likes" element={<Items kind="likes" />} />
            <Route path="list" element={<Items kind="list" />} />
            <Route path="subscription" element={<Subscription />} />
            <Route path="settings" element={<Settings />} />
            <Route path="terms" element={<Terms />} />
            <Route index element={desktop ? <Navigate to="/account/profile" replace /> : null} />
            <Route path="*" element={<Navigate to="/account" replace />} />
          </Routes>
        </div>
      </div>
    </div>
  );
}
