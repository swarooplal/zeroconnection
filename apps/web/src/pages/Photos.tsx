import { Icon } from '@zc/ui';
import { useEffect, useState } from 'react';
import { api, errorText } from '../api';
import { UnlockSheet } from '../components/Unlock';
import { ago, compact, rupees } from '../format';
import { useToast } from '../hooks';
import type { Photo } from '../types';

type Tab = 'trending' | 'hot' | 'latest';
interface Comment { id: string; body: string; createdAt: string; userName: string }

function Comments({ photo, onCount }: { photo: Photo; onCount: (n: number) => void }) {
  const [items, setItems] = useState<Comment[] | null>(null);
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => { void api<{ items: Comment[] }>('GET', `/v1/photos/${photo.id}/comments`).then((r) => setItems(r.items)).catch((e) => setErr(errorText(e))); }, [photo.id]);
  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setErr('');
    try { await api('POST', `/v1/photos/${photo.id}/comments`, { body: text.trim() }); const r = await api<{ items: Comment[] }>('GET', `/v1/photos/${photo.id}/comments`); setItems(r.items); onCount(r.items.length); setText(''); }
    catch (x) { setErr(errorText(x)); }
  }
  return (
    <div className="comments">
      {err && <div className="err" role="alert">{err}</div>}
      {items === null ? <p className="muted small">Loading…</p> : items.length === 0 ? <p className="muted small">No comments yet.</p> : items.map((c) => <p key={c.id}><b style={{ fontWeight: 500 }}>{c.userName}</b> <span className="muted">{c.body}</span></p>)}
      {photo.commentsEnabled && !photo.locked && <form onSubmit={send}><input className="input" placeholder="Add a comment" aria-label="Add a comment" maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} /><button className="btn" disabled={!text.trim()}>Post</button></form>}
    </div>
  );
}

export default function Photos() {
  const [tab, setTab] = useState<Tab>('trending');
  const [items, setItems] = useState<Photo[]>([]);
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [unlock, setUnlock] = useState<Photo | null>(null);
  const toast = useToast();

  async function load(t: Tab, p: number) {
    setLoading(true); setErr('');
    try {
      const r = await api<{ items: Photo[] }>('GET', `/v1/photos?tab=${t}&page=${p}`);
      setItems((cur) => (p === 1 ? r.items : [...cur, ...r.items])); setMore(r.items.length >= 20); setPage(p);
    } catch (e) { setErr(errorText(e)); } finally { setLoading(false); }
  }
  useEffect(() => { setOpen(null); void load(tab, 1); }, [tab]);

  const patch = (id: string, p: Partial<Photo>) => setItems((cur) => cur.map((x) => (x.id === id ? { ...x, ...p } : x)));
  async function like(p: Photo) {
    const on = !p.liked;
    patch(p.id, { liked: on, likes: p.likes + (on ? 1 : -1) });
    try { await api(on ? 'PUT' : 'DELETE', `/v1/photo/${p.id}/like`); } catch { patch(p.id, { liked: p.liked, likes: p.likes }); }
  }
  async function share() {
    const url = location.origin + '/photos';
    try { if (navigator.share) await navigator.share({ title: 'ZeroConnection', url }); else { await navigator.clipboard.writeText(url); toast.show('Link copied'); } } catch { /* cancelled */ }
  }

  return (
    <div className="wrap page">
      <div className="feed">
        <h1>Photos</h1>
        <div className="tabs" role="tablist">
          {(['trending', 'hot', 'latest'] as Tab[]).map((t) => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t[0]!.toUpperCase() + t.slice(1)}</button>)}
        </div>
        {err && <div className="err" role="alert">{err}</div>}
        {!loading && !err && items.length === 0 && <div className="empty">No photos here yet.</div>}
        {items.map((p) => (
          <article className="post" key={p.id} aria-label={p.caption}>
            <div className="who"><span className="avatar">{(p.postedAs || 'Z').charAt(0).toUpperCase()}</span><div><b>{p.postedAs || 'ZeroConnection'}</b><span className="small muted">{ago(p.createdAt)}</span></div></div>
            <div className="img">
              {p.imageUrl && <img src={p.imageUrl} alt={p.caption} loading="lazy" />}
              {p.locked && (
                <div className="lock"><Icon name="lock" size={28} /><div>Paid post</div>
                  <button className="btn onimage" onClick={() => setUnlock(p)}>Unlock{p.pricePaise ? ` · ${rupees(p.pricePaise)}` : ''}</button></div>
              )}
            </div>
            <div className="acts">
              <button onClick={() => like(p)} aria-pressed={p.liked} aria-label={p.liked ? 'Unlike' : 'Like'}><Icon name="heart" size={22} filled={p.liked} />{compact(p.likes)}</button>
              <button onClick={() => setOpen(open === p.id ? null : p.id)} aria-label="Comments" aria-expanded={open === p.id}><Icon name="comment" size={22} />{compact(p.comments)}</button>
              <button onClick={share} aria-label="Share"><Icon name="share" size={22} /></button>
            </div>
            {p.caption && <div>{p.caption}</div>}
            {open === p.id && <Comments photo={p} onCount={(n) => patch(p.id, { comments: n })} />}
          </article>
        ))}
        {loading && <div className="empty">Loading…</div>}
        {more && !loading && <button className="btn secondary block" onClick={() => load(tab, page + 1)}>Load more</button>}
      </div>
      {unlock && <UnlockSheet type="photo" id={unlock.id} name="this photo" pricePaise={unlock.pricePaise} onClose={() => setUnlock(null)} />}
      {toast.msg && <div className="toast" role="status">{toast.msg}</div>}
    </div>
  );
}
