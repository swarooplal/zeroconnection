import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, clearTokens, deviceId, deviceName, hasSession, saveTokens, setLogoutHandler, takeNotice, type Tokens } from './api';
import type { Me } from './types';

interface AuthCtx {
  me: Me | null;
  loading: boolean;
  notice: string | null;
  reload: () => Promise<void>;
  loginWithTokens: (t: Tokens) => Promise<void>;
  logout: () => Promise<void>;
}
const Ctx = createContext<AuthCtx | null>(null);
export const useAuth = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth outside provider');
  return c;
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(hasSession());
  const [notice, setNotice] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try { setMe(await api<Me>('GET', '/v1/me')); } catch { setMe(null); } finally { setLoading(false); }
  }, []);

  useEffect(() => {
    setLogoutHandler(() => { setMe(null); setNotice(takeNotice() ?? 'Your session ended. Please sign in again.'); });
    if (hasSession()) void reload(); else setLoading(false);
    return () => setLogoutHandler(null);
  }, [reload]);

  const value = useMemo<AuthCtx>(() => ({
    me, loading, notice, reload,
    loginWithTokens: async (t) => { saveTokens(t); setNotice(null); setLoading(true); await reload(); },
    logout: async () => {
      try { await api('POST', '/v1/auth/logout'); } catch { /* already signed out */ }
      clearTokens(); setMe(null); setNotice(null);
    },
  }), [me, loading, notice, reload]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const deviceBody = () => ({ deviceId: deviceId(), deviceName: deviceName() });
