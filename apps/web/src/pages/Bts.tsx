import { Icon } from '@zc/ui';
import { useEffect, useState } from 'react';
import { ApiError, api, errorText } from '../api';
import { MediaCard } from '../components/Media';
import { Modal } from '../components/Modal';
import { UnlockSheet } from '../components/Unlock';
import type { Card } from '../types';

type Tab = 'trending' | 'hot' | 'latest';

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

export default function Bts() {
  const [tab, setTab] = useState<Tab>('trending');
  const [items, setItems] = useState<Card[] | null>(null);
  const [err, setErr] = useState('');
  const [play, setPlay] = useState<Card | null>(null);
  const [unlock, setUnlock] = useState<Card | null>(null);
  useEffect(() => { setItems(null); setErr(''); api<{ items: Card[] }>('GET', `/v1/bts?tab=${tab}`).then((r) => setItems(r.items)).catch((e) => setErr(errorText(e))); }, [tab]);
  const open = (c: Card) => (c.locked ? setUnlock(c) : setPlay(c));
  return (
    <div className="wrap page">
      <h1>Behind the scenes</h1>
      <div className="tabs" role="tablist">
        {(['trending', 'hot', 'latest'] as Tab[]).map((t) => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t[0]!.toUpperCase() + t.slice(1)}</button>)}
      </div>
      {err && <div className="err" role="alert">{err}</div>}
      {items === null && !err && <div className="empty">Loading…</div>}
      {items?.length === 0 && <div className="empty">Nothing here yet.</div>}
      {items && items.length > 0 && <div className="grid">{items.map((c) => <MediaCard key={c.id} item={c} onOpen={open} />)}</div>}
      {play && <Player item={play} onClose={() => setPlay(null)} onLocked={() => { setUnlock(play); setPlay(null); }} />}
      {unlock && <UnlockSheet type="bts" id={unlock.id} name={unlock.title} pricePaise={unlock.pricePaise} onClose={() => setUnlock(null)} />}
    </div>
  );
}
