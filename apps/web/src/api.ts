const BASE: string = (import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:4000';
const K = { access: 'zc_access', refresh: 'zc_refresh', device: 'zc_device', notice: 'zc_notice' };

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public extra?: Record<string, unknown>) {
    super(message);
  }
}

const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string | null) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* private mode */ } };

/** One stable id per browser, so "one device at a time" can tell this browser from another. */
export function deviceId(): string {
  let id = read(K.device);
  if (!id) {
    id = 'web-' + (globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36));
    write(K.device, id);
  }
  return id;
}
export const deviceName = () => (/Mobi|Android|iPhone/i.test(navigator.userAgent) ? 'Mobile browser' : 'Web browser');

export interface Tokens { accessToken: string; refreshToken: string }
export const hasSession = () => !!read(K.refresh);
export const saveTokens = (t: Tokens) => { write(K.access, t.accessToken); write(K.refresh, t.refreshToken); };
export const clearTokens = () => { write(K.access, null); write(K.refresh, null); };
export const takeNotice = () => { const n = read(K.notice); write(K.notice, null); return n; };

let onLogout: (() => void) | null = null;
export const setLogoutHandler = (fn: (() => void) | null) => { onLogout = fn; };

let refreshing: Promise<boolean> | null = null;
/** Rotates the refresh token. Concurrent callers share one request, because each refresh token works only once. */
function refresh(): Promise<boolean> {
  refreshing ??= (async () => {
    const rt = read(K.refresh);
    if (!rt) return false;
    try {
      const res = await fetch(BASE + '/v1/auth/refresh', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refreshToken: rt, deviceId: deviceId() }) });
      if (!res.ok) {
        const j = await res.json().catch(() => null);
        if (j?.error?.code === 'logged_in_elsewhere' || j?.error?.code === 'session_revoked') write(K.notice, 'You were signed out. This account may have been signed in on another device.');
        return false;
      }
      saveTokens(await res.json());
      return true;
    } catch {
      return false;
    }
  })().finally(() => { refreshing = null; });
  return refreshing;
}

async function once(method: string, path: string, body: unknown, auth: boolean): Promise<Response> {
  const headers: Record<string, string> = {};
  const token = read(K.access);
  if (auth && token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  try {
    return await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, 'network', 'Cannot reach the server. Check your connection.');
  }
}

export async function api<T = unknown>(method: string, path: string, body?: unknown, opts: { auth?: boolean } = {}): Promise<T> {
  const auth = opts.auth !== false;
  let res = await once(method, path, body, auth);
  if (res.status === 401 && auth && hasSession()) {
    if (await refresh()) res = await once(method, path, body, auth);
    else { clearTokens(); onLogout?.(); }
  }
  let data: any = null;
  try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok) {
    const e = data?.error ?? {};
    throw new ApiError(res.status, e.code ?? 'error', e.message ?? `Request failed (${res.status})`, e);
  }
  return data as T;
}

export const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');
