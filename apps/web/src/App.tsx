import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './auth';
import Shell from './components/Shell';
import Account from './pages/Account';
import Bts from './pages/Bts';
import Checkout from './pages/Checkout';
import Home from './pages/Home';
import Login from './pages/Login';
import Photos from './pages/Photos';
import Plans from './pages/Plans';
import Search from './pages/Search';
import Section from './pages/Section';
import Success from './pages/Success';
import Video from './pages/Video';

export default function App() {
  const { me, loading } = useAuth();
  const { pathname } = useLocation();
  if (loading) return <div className="empty" style={{ paddingTop: 120 }}>Loading…</div>;
  if (!me) return <Login />;
  if (pathname === '/login') return <Navigate to="/" replace />;
  return (
    <Routes>
      <Route element={<Shell />}>
        <Route index element={<Home />} />
        <Route path="section/:key" element={<Section />} />
        <Route path="search" element={<Search />} />
        <Route path="video/:id" element={<Video kind="video" />} />
        <Route path="photos" element={<Photos />} />
        <Route path="bts" element={<Bts />} />
        <Route path="bts/:id" element={<Video kind="bts" />} />
        <Route path="plans" element={<Plans />} />
        <Route path="checkout" element={<Checkout />} />
        <Route path="payment-success" element={<Success />} />
        <Route path="account/*" element={<Account />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
