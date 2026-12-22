import { Icon } from '@zc/ui';
import { useCallback, useEffect, useState } from 'react';
import { ApiError, api, errorText } from '../api';
import { MediaCard } from '../components/Media';
import { Modal } from '../components/Modal';
import { UnlockSheet } from '../components/Unlock';
import type { Card, Section } from '../types';

type Tab = 'latest' | 'trending' | 'hot';

function Player({ item, onClose, onLocked }: { item: Card; onClose: () => void; onLocked: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let live = true;
    api<{ url: string }>('POST', `/v1/bts/${item.id}/playback`).then((r) => live && setUrl(r.url))
      .catch((e) => { if (!live) return; if (e instanceof ApiError && e.code === 'payment_required') onLocked(); else setErr(errorText(e)); });
    return () => { live = false; };
  }, [item.id, onLocked]);
  return (
    <Modal title={item.title} onClose={onClose}>
      {err && <div className="err" role="alert">{err}</div>}
      <div className="player" style={{ marginBottom: 16 }}>{url ? <video src={url} controls autoPlay playsInline controlsList="nodownload" /> : !err && <div className="empty" style={{ color: '#fff' }}>Loading…</div>}</div>
      <button className="btn soft block" onClick={onClose}><Icon name="x" size={16} />Close</button>
    </Modal>
  );
}

function RankedRow({ s, open }: { s: Section; open: (c: Card) => void }) {
  return (
    <section className="section" aria-label={s.title}>
      <div className="sh"><h2>{s.title}</h2></div>
      <ol className="row rankrow land">
        {s.items.map((c, i) => (
          <li key={c.id} className="rankitem">
            <span className="num" aria-hidden="true">{c.rank ?? i + 1}</span>
            <MediaCard item={c} onOpen={open} />
          </li>
        ))}
      </ol>
    </section>
  );
}

function PlainRow({ s, open }: { s: Section; open: (c: Card) => void }) {
  return (
    <section className="section" aria-label={s.title}>
      <div className="sh"><h2>{s.title}</h2></div>
      <div className="row">{s.items.map((c) => <MediaCard key={c.id} item={c} onOpen={open} />)}</div>
    </section>
  );
}

export default function Bts() {
  const [view, setView] = useState<'rows' | 'grid'>('rows');
  const [sections, setSections] = useState<Section[] | null>(null);
  const [tab, setTab] = useState<Tab>('latest');
  const [grid, setGrid] = useState<Card[] | null>(null);
  const [err, setErr] = useState('');
  const [play, setPlay] = useState<Card | null>(null);
  const [unlock, setUnlock] = useState<Card | null>(null);

  useEffect(() => { api<{ sections: Section[] }>('GET', '/v1/bts/home').then((r) => setSections(r.sections)).catch((e) => setErr(errorText(e))); }, []);
  const loadGrid = useCallback((t: Tab) => { setGrid(null); setErr(''); api<{ items: Card[] }>('GET', `/v1/bts?tab=${t}`).then((r) => setGrid(r.items)).catch((e) => setErr(errorText(e))); }, []);
  useEffect(() => { if (view === 'grid') loadGrid(tab); }, [view, tab, loadGrid]);

  const open = (c: Card) => (c.locked ? setUnlock(c) : setPlay(c));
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
          {sections?.map((s) => (s.key === 'top10' ? <RankedRow key={s.key} s={s} open={open} /> : <PlainRow key={s.key} s={s} open={open} />))}
        </>
      )}
      {view === 'grid' && (
        <>
          <div className="tabs" role="tablist">
            {(['latest', 'trending', 'hot'] as Tab[]).map((t) => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t[0]!.toUpperCase() + t.slice(1)}</button>)}
          </div>
          {grid === null && !err && <div className="empty">Loading…</div>}
          {grid?.length === 0 && <div className="empty">Nothing here yet.</div>}
          {grid && grid.length > 0 && <div className="grid">{grid.map((c) => <MediaCard key={c.id} item={c} onOpen={open} />)}</div>}
        </>
      )}
      {play && <Player item={play} onClose={() => setPlay(null)} onLocked={() => { setUnlock(play); setPlay(null); }} />}
      {unlock && <UnlockSheet type="bts" id={unlock.id} name={unlock.title} pricePaise={unlock.pricePaise} onClose={() => setUnlock(null)} />}
    </div>
  );
}
