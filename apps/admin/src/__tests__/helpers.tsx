import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ReactElement } from 'react';
import { vi } from 'vitest';
import { AuthProvider } from '../auth';
import { setToken } from '../api';

export type Handler = (url: string, init: RequestInit) => { status?: number; body?: unknown } | undefined;

/** Replaces fetch with a router. Every call is recorded in `calls`. Unmatched calls fail the test loudly. */
export function mockApi(handlers: Record<string, Handler | { status?: number; body?: unknown }>) {
  const calls: { method: string; path: string; body: any }[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
    const path = url.replace(/^https?:\/\/[^/]+/, '');
    const method = init.method ?? 'GET';
    const body = init.body ? JSON.parse(init.body as string) : undefined;
    calls.push({ method, path, body });
    const key = Object.keys(handlers).find((k) => { const [m, p] = k.split(' '); return m === method && (p.endsWith('*') ? path.startsWith(p.slice(0, -1)) : path === p); });
    if (!key) throw new Error(`Unexpected request: ${method} ${path}`);
    const h = handlers[key];
    const r = typeof h === 'function' ? h(path, init) : h;
    const status = r?.status ?? 200;
    return { ok: status < 400, status, json: async () => r?.body ?? {} } as Response;
  }));
  return calls;
}

export function loggedInAs(role: 'owner' | 'editor' | 'support' = 'owner') {
  setToken('test-token');
  sessionStorage.setItem('zc_admin_user', JSON.stringify({ id: 'a1', name: 'Tester', role }));
}

export function renderAt(ui: ReactElement, path = '/') {
  return render(<MemoryRouter initialEntries={[path]}><AuthProvider>{ui}</AuthProvider></MemoryRouter>);
}
