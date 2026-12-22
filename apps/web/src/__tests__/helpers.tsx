import { vi } from 'vitest';

export type Reply = { status?: number; body?: unknown };
export type Handler = Reply | ((path: string, body: any) => Reply | undefined);

/** Replaces fetch with a router. Every call is recorded. Unmatched calls fail the test loudly. */
export function mockApi(handlers: Record<string, Handler>) {
  const calls: { method: string; path: string; body: any; auth?: string }[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
    const path = url.replace(/^https?:\/\/[^/]+/, '');
    const method = init.method ?? 'GET';
    const body = init.body ? JSON.parse(init.body as string) : undefined;
    calls.push({ method, path, body, auth: (init.headers as Record<string, string> | undefined)?.authorization });
    const key = Object.keys(handlers).find((k) => { const [m, p] = k.split(' '); return m === method && (p!.endsWith('*') ? path.startsWith(p!.slice(0, -1)) : path === p); });
    if (!key) throw new Error(`Unexpected request: ${method} ${path}`);
    const h = handlers[key]!;
    const r = typeof h === 'function' ? h(path, body) : h;
    const status = r?.status ?? 200;
    return { ok: status < 400, status, json: async () => r?.body ?? {} } as Response;
  }));
  return calls;
}
