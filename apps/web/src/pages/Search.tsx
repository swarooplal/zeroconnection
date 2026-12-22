import { useSearchParams } from 'react-router-dom';
import { api, errorText } from '../api';
import { MediaCard } from '../components/Media';
import { useLoad } from '../hooks';
import type { Card, Section } from '../types';

/** Searches what is already on the home rows, so it needs no extra server call. */
export default function Search() {
  const { data, error } = useLoad(() => api<{ sections: Section[] }>('GET', '/v1/home'), []);
  const [params] = useSearchParams();
  const q = params.get('q') ?? '';
  const all = new Map<string, Card>();
  data?.sections.forEach((s) => s.items.forEach((i) => all.set(i.id, i)));
  const needle = q.trim().toLowerCase();
  const hits = needle ? [...all.values()].filter((i) => i.title.toLowerCase().includes(needle) || (i.language ?? '').toLowerCase().includes(needle)) : [];
  return (
    <div className="wrap page">
      {error && <div className="err" role="alert">{errorText(error)}</div>}
      <div>
        {needle && hits.length === 0 && <div className="empty">No videos match “{q}”.</div>}
        {hits.length > 0 && <div className="grid">{hits.map((i) => <MediaCard key={i.id} item={i} />)}</div>}
        {!needle && <div className="empty">Type a title or a language in the search bar above.</div>}
      </div>
    </div>
  );
}
