import { Icon, LogoLockup } from '@zc/ui';
import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../auth';
import SearchBox from './SearchBox';

const NAV = [['/', 'Home', 'home'], ['/photos', 'Photos', 'image'], ['/bts', 'BTS', 'film']] as const;

export default function Shell() {
  const { me } = useAuth();
  const { pathname } = useLocation();
  const [searching, setSearching] = useState(false);
  const initial = (me?.user.name || me?.user.email || 'U').trim().charAt(0).toUpperCase();
  const on = (to: string) => (to === '/' ? pathname === '/' : pathname.startsWith(to));
  return (
    <>
      <header className={`topbar${searching ? ' searching' : ''}`}>
        <div className="wrap">
          <Link to="/" aria-label="ZeroConnection home"><LogoLockup height={24} /></Link>
          <nav className="links" aria-label="Main">
            {NAV.map(([to, label]) => <NavLink key={to} to={to} className={on(to) ? 'on' : ''}>{label}</NavLink>)}
          </nav>
          <div className="right">
            <SearchBox onToggle={setSearching} />
            <Link to="/account" className="avatar" aria-label="Account">{initial}</Link>
          </div>
        </div>
      </header>
      <Outlet />
      <footer className="footer">
        <div className="wrap"><span>© {new Date().getFullYear()} ZeroConnection</span><nav><Link to="/account/terms">Terms</Link><Link to="/account/terms">Privacy</Link><Link to="/account/terms">Help</Link></nav></div>
      </footer>
      <nav className="tabbar" aria-label="Tabs">
        {[...NAV, ['/account', 'Profile', 'user'] as const].map(([to, label, icon]) => (
          <NavLink key={to} to={to} className={on(to) ? 'on' : ''}><Icon name={icon} size={22} />{label}</NavLink>
        ))}
      </nav>
    </>
  );
}
