import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { localizeUrls } from './url';

/** Where the API is. A real phone running Expo Go reaches the computer that started Expo; the Android emulator uses 10.0.2.2. */
function resolveBase(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv) return fromEnv;
  if (Platform.OS === 'web') return 'http://localhost:4000';
  const host = (Constants.expoConfig?.hostUri ?? '').split(':')[0];
  if (host && host !== 'localhost' && host !== '127.0.0.1') return `http://${host}:4000`;
  return Platform.OS === 'android' ? 'http://10.0.2.2:4000' : 'http://localhost:4000';
}
export const BASE = resolveBase();

const K = { access: 'zc_access', refresh: 'zc_refresh', device: 'zc_device', notice: 'zc_notice' };
const mem: Record<string, string | null> = {};

const store = {
  get: async (k: string): Promise<string | null> => {
    try { return Platform.OS === 'web' ? localStorage.getItem(k) : await SecureStore.getItemAsync(k); } catch { return null; }
  },
  set: (k: string, v: string | null) => {
    try {
      if (Platform.OS === 'web') { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); }
      else if (v === null) void SecureStore.deleteItemAsync(k); else void SecureStore.setItemAsync(k, v);
    } catch { /* storage unavailable */ }
  },
};
const read = (k: string) => mem[k] ?? null;
const write = (k: string, v: string | null) => { mem[k] = v; store.set(k, v); };

/** Loads the saved sign-in into memory once, before the first screen. */
export async function initStorage() {
  for (const k of Object.values(K)) mem[k] = await store.get(k);
  if (!mem[K.device]) write(K.device, `${Platform.OS}-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`);
}
export const deviceId = () => read(K.device) ?? 'unknown';
export const deviceName = () => (Platform.OS === 'ios' ? 'iPhone app' : Platform.OS === 'android' ? 'Android app' : 'Web preview');

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public extra?: Record<string, unknown>) { super(message); }
}
export const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Please try again.');

export interface Tokens { accessToken: string; refreshToken: string }
export const hasSession = () => !!read(K.refresh);
export const saveTokens = (t: Tokens) => { write(K.access, t.accessToken); write(K.refresh, t.refreshToken); };
export const clearTokens = () => { write(K.access, null); write(K.refresh, null); };
export const takeNotice = () => { const n = read(K.notice); write(K.notice, null); return n; };

let onLogout: (() => void) | null = null;
export const setLogoutHandler = (fn: (() => void) | null) => { onLogout = fn; };

let refreshing: Promise<boolean> | null = null;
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
    } catch { return false; }
  })().finally(() => { refreshing = null; });
  return refreshing;
}

async function once(method: string, path: string, body: unknown, auth: boolean): Promise<Response> {
  const headers: Record<string, string> = {};
  const token = read(K.access);
  if (auth && token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  try { return await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }); }
  catch { throw new ApiError(0, 'network', 'Cannot reach the server. Check your connection.'); }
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
  return localizeUrls(data, BASE) as T;
}
