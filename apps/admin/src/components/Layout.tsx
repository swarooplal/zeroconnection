import { Icon, LogoLockup, type IconName } from '@zc/ui';
import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../auth';

const LINKS: [string, string, IconName][] = [
  ['/', 'Dashboard', 'grid'], ['/users', 'Users', 'users'], ['/videos', 'Videos', 'film'], ['/photos', 'Photos', 'image'],
  ['/bts', 'Behind the scenes', 'clapper'], ['/plans', 'Subscriptions', 'crown'], ['/payments', 'Payments', 'card'],
];

export default function Layout() {
  const { admin, logout } = useAuth();
  const initial = (admin?.name || 'A').trim().charAt(0).toUpperCase();
  return (
    <div className="shell">
      <aside className="side">
        <div className="brand"><LogoLockup height={18} /></div>
        <div className="side-label">ADMIN</div>
        <nav className="nav" aria-label="Main">
          {LINKS.map(([to, label, icon]) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => (isActive ? 'active' : '')}><Icon name={icon} size={20} /><span>{label}</span></NavLink>
          ))}
        </nav>
        <div className="who">
          <span className="avatar">{initial}</span>
          <div className="who-text"><strong>{admin?.name}</strong><button className="linkbtn" onClick={logout}>Sign out</button></div>
        </div>
      </aside>
      <main className="main"><Outlet /></main>
    </div>
  );
}
