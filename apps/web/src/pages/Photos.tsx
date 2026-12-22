import { Icon } from '@zc/ui';
import { useCallback, useEffect, useState } from 'react';
import { api, errorText } from '../api';
import { PhotoTile, PhotoViewer } from '../components/PhotoViewer';
import { UnlockSheet } from '../components/Unlock';
import { useToast } from '../hooks';
import type { Photo } from '../types';

type Tab = 'latest' | 'trending' | 'hot';
interface PSection { key: string; title: string; items: Photo[] }
type Ctx = { list: Photo[]; index: number } | null;

function RankedRow({ s, open }: { s: PSection; open: (i: number) => void }) {
  return (
    <section className="section" aria-label={s.title}>
      <div className="sh"><h2>{s.title}</h2></div>
      <ol className="row rankrow">
        {s.items.map((p, i) => (
          <li key={p.id} className="rankitem">
            <span className="num" aria-hidden="true">{p.rank ?? i + 1}</span>
            <PhotoTile p={p} onOpen={() => open(i)} rank />
          </li>
        ))}
      </ol>
    </section>
  );
}

function PhotoRow({ s, open }: { s: PSection; open: (i: number) => void }) {
  return (
    <section className="section" aria-label={s.title}>
      <div className="sh"><h2>{s.title}</h2></div>
      <div className="row prow">{s.items.map((p, i) => <PhotoTile key={p.id} p={p} onOpen={() => open(i)} />)}</div>
    </section>
  );
}

export default function Photos() {
  const [view, setView] = useState<'rows' | 'grid'>('rows');
  const [sections, setSections] = useState<PSection[] | null>(null);
  const [tab, setTab] = useState<Tab>('latest');
  const [grid, setGrid] = useState<Photo[]>([]);
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [gridLoading, setGridLoading] = useState(false);
  const [err, setErr] = useState('');
  const [ctx, setCtx] = useState<Ctx>(null);
  const [unlock, setUnlock] = useState<Photo | null>(null);
  const toast = useToast();

  useEffect(() => { api<{ sections: PSection[] }>('GET', '/v1/photos/home').then((r) => setSections(r.sections)).catch((e) => setErr(errorText(e))); }, []);

  const loadGrid = useCallback(async (t: Tab, p: number) => {
    setGridLoading(true); setErr('');
    try {
      const r = await api<{ items: Photo[] }>('GET', `/v1/photos?tab=${t}&page=${p}`);
      setGrid((cur) => (p === 1 ? r.items : [...cur, ...r.items])); setMore(r.items.length >= 20); setPage(p);
    } catch (e) { setErr(errorText(e)); } finally { setGridLoading(false); }
  }, []);
  useEffect(() => { if (view === 'grid') void loadGrid(tab, 1); }, [view, tab, loadGrid]);

  // One change (like, comment count) is applied to every list that shows that photo.
  const patch = (id: string, p: Partial<Photo>) => {
    setSections((cur) => cur && cur.map((s) => ({ ...s, items: s.items.map((x) => (x.id === id ? { ...x, ...p } : x)) })));
    setGrid((cur) => cur.map((x) => (x.id === id ? { ...x, ...p } : x)));
    setCtx((c) => c && { ...c, list: c.list.map((x) => (x.id === id ? { ...x, ...p } : x)) });
  };
  async function like(p: Photo) {
    const on = !p.liked;
    patch(p.id, { liked: on, likes: p.likes + (on ? 1 : -1) });
    try { await api(on ? 'PUT' : 'DELETE', `/v1/photo/${p.id}/like`); } catch { patch(p.id, { liked: p.liked, likes: p.likes }); }
  }
  async function share() {
    const url = location.origin + '/photos';
    try { if (navigator.share) await navigator.share({ title: 'ZeroConnection', url }); else { await navigator.clipboard.writeText(url); toast.show('Link copied'); } } catch { /* cancelled */ }
  }
  const openFrom = (list: Photo[]) => (i: number) => setCtx({ list, index: i });
  const empty = sections !== null && sections.length === 0;

  return (
    <div className="wrap page">
      <div className="phead">
        <h1>Photos</h1>
        <div className="seg" role="group" aria-label="View">
          <button className={view === 'rows' ? 'on' : ''} aria-pressed={view === 'rows'} onClick={() => setView('rows')}><Icon name="list" size={18} />Browse</button>
          <button className={view === 'grid' ? 'on' : ''} aria-pressed={view === 'grid'} onClick={() => setView('grid')}><Icon name="grid" size={18} />Grid</button>
        </div>
      </div>
      {err && <div className="err" role="alert">{err}</div>}
      {view === 'rows' && (
        <>
          {sections === null && !err && <div className="empty">Loading…</div>}
          {empty && <div className="empty">No photos here yet.</div>}
          {sections?.map((s) => (s.key === 'top10'
            ? <RankedRow key={s.key} s={s} open={openFrom(s.items)} />
            : <PhotoRow key={s.key} s={s} open={openFrom(s.items)} />))}
        </>
      )}
      {view === 'grid' && (
        <>
          <div className="tabs" role="tablist">
            {(['latest', 'trending', 'hot'] as Tab[]).map((t) => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t[0]!.toUpperCase() + t.slice(1)}</button>)}
          </div>
          {!gridLoading && !err && grid.length === 0 && <div className="empty">No photos here yet.</div>}
          <div className="pgrid">{grid.map((p, i) => <PhotoTile key={p.id} p={p} onOpen={() => openFrom(grid)(i)} />)}</div>
          {gridLoading && <div className="empty">Loading…</div>}
          {more && !gridLoading && <button className="btn secondary block" style={{ marginTop: 24 }} onClick={() => loadGrid(tab, page + 1)}>Load more</button>}
        </>
      )}
      {ctx && <PhotoViewer list={ctx.list} index={ctx.index} onIndex={(i) => setCtx({ ...ctx, index: i })} onClose={() => setCtx(null)} onLike={like} onUnlock={(p) => { setCtx(null); setUnlock(p); }} onShare={share} onCount={(id, n) => patch(id, { comments: n })} />}
      {unlock && <UnlockSheet type="photo" id={unlock.id} name="this photo" pricePaise={unlock.pricePaise} onClose={() => setUnlock(null)} />}
      {toast.msg && <div className="toast" role="status">{toast.msg}</div>}
    </div>
  );
}
