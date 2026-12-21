import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, getToken, onUnauthorized, setToken } from './api';

export interface AdminUser {
  id: string;
  name: string;
  role: 'owner' | 'editor' | 'support';
}
interface Ctx {
  admin: AdminUser | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  can: (action: 'content' | 'plans' | 'users') => boolean;
  notice: string;
}
const AuthCtx = createContext<Ctx | null>(null);
const ADMIN_KEY = 'zc_admin_user';

function stored(): AdminUser | null {
  try {
    if (!getToken()) return null;
    return JSON.parse(sessionStorage.getItem(ADMIN_KEY) ?? 'null');
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [admin, setAdmin] = useState<AdminUser | null>(stored);
  const [notice, setNotice] = useState('');

  const logout = useCallback(() => {
    setToken(null);
    sessionStorage.removeItem(ADMIN_KEY);
    setAdmin(null);
  }, []);

  useEffect(() => {
    onUnauthorized(() => {
      setNotice('Your session expired. Please sign in again.');
      logout();
    });
    return () => onUnauthorized(null);
  }, [logout]);

  const login = useCallback(async (email: string, password: string) => {
    const r = await api<{ token: string; admin: AdminUser }>('POST', '/admin/auth/login', { email, password });
    setToken(r.token);
    sessionStorage.setItem(ADMIN_KEY, JSON.stringify(r.admin));
    setNotice('');
    setAdmin(r.admin);
  }, []);

  const can = useCallback(
    (action: 'content' | 'plans' | 'users') => {
      if (!admin) return false;
      if (action === 'content') return admin.role === 'owner' || admin.role === 'editor';
      if (action === 'plans') return admin.role === 'owner';
      return admin.role === 'owner' || admin.role === 'support';
    },
    [admin],
  );

  const value = useMemo(() => ({ admin, login, logout, can, notice }), [admin, login, logout, can, notice]);
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export function useAuth() {
  const c = useContext(AuthCtx);
  if (!c) throw new Error('useAuth must be used inside AuthProvider');
  return c;
}
