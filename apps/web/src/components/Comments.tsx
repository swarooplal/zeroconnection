import { useEffect, useState } from 'react';
import { api, errorText } from '../api';
import type { Photo } from '../types';

interface Comment { id: string; body: string; createdAt: string; userName: string }

export function Comments({ photo, onCount }: { photo: Photo; onCount: (n: number) => void }) {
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

