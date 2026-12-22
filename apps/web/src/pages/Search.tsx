import { Icon } from '@zc/ui';
import { useState } from 'react';
import { api, errorText } from '../api';
import { MediaCard } from '../components/Media';
import { useLoad } from '../hooks';
import type { Card, Section } from '../types';

/** Searches what is already on the home rows, so it needs no extra server call. */
export default function Search() {
  const { data, error } = useLoad(() => api<{ sections: Section[] }>('GET', '/v1/home'), []);
  const [q, setQ] = useState('');
  const all = new Map<string, Card>();
  data?.sections.forEach((s) => s.items.forEach((i) => all.set(i.id, i)));
  const needle = q.trim().toLowerCase();
  const hits = needle ? [...all.values()].filter((i) => i.title.toLowerCase().includes(needle) || (i.language ?? '').toLowerCase().includes(needle)) : [];
  return (
    <div className="wrap page">
      <div className="phone" style={{ maxWidth: 560 }}><Icon name="search" size={20} /><input autoFocus type="search" placeholder="Search videos" aria-label="Search videos" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      {error && <div className="err" role="alert" style={{ marginTop: 16 }}>{errorText(error)}</div>}
      <div style={{ marginTop: 28 }}>
        {needle && hits.length === 0 && <div className="empty">No videos match “{q}”.</div>}
        {hits.length > 0 && <div className="grid">{hits.map((i) => <MediaCard key={i.id} item={i} />)}</div>}
        {!needle && <div className="empty">Type a title or a language.</div>}
      </div>
    </div>
  );
}
