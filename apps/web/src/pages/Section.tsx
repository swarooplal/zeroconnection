import { useParams } from 'react-router-dom';
import { Link } from 'react-router-dom';
import { Icon } from '@zc/ui';
import { api, errorText } from '../api';
import { MediaCard } from '../components/Media';
import { useLoad } from '../hooks';
import type { Section as S } from '../types';

export default function Section() {
  const { key = '' } = useParams();
  const { data, error, loading } = useLoad(() => api<{ sections: S[] }>('GET', '/v1/home'), []);
  const s = data?.sections.find((x) => x.key === key);
  return (
    <div className="wrap page">
      <Link to="/" className="backlink" style={{ display: 'inline-flex' }}><Icon name="arrow-left" size={18} />Home</Link>
      <h1 style={{ marginBottom: 24 }}>{s?.title ?? 'Videos'}</h1>
      {error && <div className="err" role="alert">{errorText(error)}</div>}
      {loading && !data && <div className="empty">Loading…</div>}
      {data && !s && <div className="empty">This list is empty.</div>}
      {s && <div className="grid">{s.items.map((i) => <MediaCard key={i.id} item={i} />)}</div>}
    </div>
  );
}
