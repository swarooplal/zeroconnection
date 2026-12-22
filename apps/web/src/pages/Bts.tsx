import { Icon } from '@zc/ui';
import { useCallback, useEffect, useState } from 'react';
import { api, errorText } from '../api';
import { MediaCard } from '../components/Media';
import type { Card, Section } from '../types';

type Tab = 'latest' | 'trending' | 'hot';

function RankedRow({ s }: { s: Section }) {
  return (
    <section className="section" aria-label={s.title}>
      <div className="sh"><h2>{s.title}</h2></div>
      <ol className="row rankrow land">
        {s.items.map((c, i) => (
          <li key={c.id} className="rankitem">
            <span className="num" aria-hidden="true">{c.rank ?? i + 1}</span>
            <MediaCard item={c} />
          </li>
        ))}
      </ol>
    </section>
  );
}

function PlainRow({ s }: { s: Section }) {
  return (
    <section className="section" aria-label={s.title}>
      <div className="sh"><h2>{s.title}</h2></div>
      <div className="row">{s.items.map((c) => <MediaCard key={c.id} item={c} />)}</div>
    </section>
  );
}

export default function Bts() {
  const [view, setView] = useState<'rows' | 'grid'>('rows');
  const [sections, setSections] = useState<Section[] | null>(null);
  const [tab, setTab] = useState<Tab>('latest');
  const [grid, setGrid] = useState<Card[] | null>(null);
  const [err, setErr] = useState('');

  useEffect(() => { api<{ sections: Section[] }>('GET', '/v1/bts/home').then((r) => setSections(r.sections)).catch((e) => setErr(errorText(e))); }, []);
  const loadGrid = useCallback((t: Tab) => { setGrid(null); setErr(''); api<{ items: Card[] }>('GET', `/v1/bts?tab=${t}`).then((r) => setGrid(r.items)).catch((e) => setErr(errorText(e))); }, []);
  useEffect(() => { if (view === 'grid') loadGrid(tab); }, [view, tab, loadGrid]);

  const empty = sections !== null && sections.length === 0;
  return (
    <div className="wrap page">
      <div className="phead">
        <h1>Behind the scenes</h1>
        <div className="seg" role="group" aria-label="View">
          <button className={view === 'rows' ? 'on' : ''} aria-pressed={view === 'rows'} onClick={() => setView('rows')}><Icon name="list" size={18} />Browse</button>
          <button className={view === 'grid' ? 'on' : ''} aria-pressed={view === 'grid'} onClick={() => setView('grid')}><Icon name="grid" size={18} />Grid</button>
        </div>
      </div>
      {err && <div className="err" role="alert">{err}</div>}
      {view === 'rows' && (
        <>
          {sections === null && !err && <div className="empty">Loading…</div>}
          {empty && <div className="empty">Nothing here yet.</div>}
          {sections?.map((s) => (s.key === 'top10' ? <RankedRow key={s.key} s={s} /> : <PlainRow key={s.key} s={s} />))}
        </>
      )}
      {view === 'grid' && (
        <>
          <div className="tabs" role="tablist">
            {(['latest', 'trending', 'hot'] as Tab[]).map((t) => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t[0]!.toUpperCase() + t.slice(1)}</button>)}
          </div>
          {grid === null && !err && <div className="empty">Loading…</div>}
          {grid?.length === 0 && <div className="empty">Nothing here yet.</div>}
          {grid && grid.length > 0 && <div className="grid">{grid.map((c) => <MediaCard key={c.id} item={c} />)}</div>}
        </>
      )}
    </div>
  );
}
