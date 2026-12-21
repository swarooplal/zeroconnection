import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../auth';

const LINKS = [
  ['/', 'Dashboard'], ['/users', 'Users'], ['/videos', 'Videos'], ['/photos', 'Photos'], ['/bts', 'BTS'], ['/plans', 'Subscriptions'], ['/payments', 'Payments'],
] as const;

export default function Layout() {
  const { admin, logout } = useAuth();
  return (
    <div className="shell">
      <aside className="side">
        <div className="brand">ZEROCONNECTION</div>
        <nav className="nav" aria-label="Main">
          {LINKS.map(([to, label]) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => (isActive ? 'active' : '')}>{label}</NavLink>
          ))}
        </nav>
        <div className="who">
          <div>{admin?.name} · {admin?.role}</div>
          <button className="btn secondary small" style={{ marginTop: 8 }} onClick={logout}>Sign out</button>
        </div>
      </aside>
      <main className="main"><Outlet /></main>
    </div>
  );
}
