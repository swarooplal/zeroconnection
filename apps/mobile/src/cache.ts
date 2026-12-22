import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';
import type { Card } from './types';

/** Tiny stale-while-revalidate cache: screens paint instantly from the last answer, then refresh quietly. */
const store = new Map<string, { data: unknown; at: number }>();
const subs = new Map<string, Set<() => void>>();
const cards = new Map<string, Card>();

export const cardFor = (type: 'video' | 'bts', id: string) => cards.get(`${type}:${id}`);
function remember(data: any) {
  const lists: Card[][] = [];
  if (Array.isArray(data?.sections)) for (const s of data.sections) if (Array.isArray(s?.items)) lists.push(s.items);
  if (Array.isArray(data?.items)) lists.push(data.items);
  for (const l of lists) for (const c of l) if (c?.id && (c.type === 'video' || c.type === 'bts')) cards.set(`${c.type}:${c.id}`, c);
}
export function setCached(key: string, data: unknown) {
  store.set(key, { data, at: Date.now() });
  remember(data);
  subs.get(key)?.forEach((f) => f());
}
export const clearCache = () => { store.clear(); cards.clear(); };

/** Called right after sign-in so the first visit to every tab is already filled. */
export function prefetch() {
  for (const p of ['/v1/home', '/v1/photos/home', '/v1/bts/home']) void api(('GET'), p).then((d) => setCached(p, d)).catch(() => {});
}

export function useSWR<T>(key: string, maxAgeMs = 60_000) {
  const read = () => (store.get(key)?.data as T | undefined) ?? null;
  const [data, setLocal] = useState<T | null>(read);
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(read() === null);
  const seq = useRef(0);
  const load = useCallback((force = false) => {
    const hit = store.get(key);
    if (!force && hit && Date.now() - hit.at < maxAgeMs) { setLoading(false); return; }
    const id = ++seq.current;
    if (!hit) setLoading(true);
    api<T>('GET', key).then((d) => { if (id === seq.current) { setCached(key, d); setError(null); } })
      .catch((e) => { if (id === seq.current) setError(e instanceof Error ? e : new Error(String(e))); })
      .finally(() => { if (id === seq.current) setLoading(false); });
  }, [key, maxAgeMs]);
  useEffect(() => {
    setLocal(read());
    const f = () => setLocal(read());
    let set = subs.get(key); if (!set) subs.set(key, (set = new Set())); set.add(f);
    load();
    return () => { set!.delete(f); seq.current++; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, load]);
  /** Updates the screen and the cache together (used for likes, comment counts). */
  const setData = useCallback((v: T | null | ((cur: T | null) => T | null)) => {
    const next = typeof v === 'function' ? (v as (c: T | null) => T | null)(read()) : v;
    if (next !== null) setCached(key, next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return { data, error, loading, setData, reload: () => load(true) };
}
