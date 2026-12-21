import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth';
import Layout from './components/Layout';
import ContentForm from './pages/ContentForm';
import ContentList from './pages/ContentList';
import Dashboard from './pages/Dashboard';
import Login from './pages/Login';
import Payments from './pages/Payments';
import Plans from './pages/Plans';
import UserDetail from './pages/UserDetail';
import Users from './pages/Users';

export default function App() {
  const { admin } = useAuth();
  if (!admin) return <Login />;
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="users" element={<Users />} />
        <Route path="users/:id" element={<UserDetail />} />
        <Route path="videos" element={<ContentList type="video" />} />
        <Route path="videos/new" element={<ContentForm type="video" />} />
        <Route path="videos/:id" element={<ContentForm type="video" />} />
        <Route path="photos" element={<ContentList type="photo" />} />
        <Route path="photos/new" element={<ContentForm type="photo" />} />
        <Route path="photos/:id" element={<ContentForm type="photo" />} />
        <Route path="bts" element={<ContentList type="bts" />} />
        <Route path="bts/new" element={<ContentForm type="bts" />} />
        <Route path="bts/:id" element={<ContentForm type="bts" />} />
        <Route path="plans" element={<Plans />} />
        <Route path="payments" element={<Payments />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
