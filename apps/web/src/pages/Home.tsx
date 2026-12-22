import { Link } from 'react-router-dom';
import { api, errorText } from '../api';
import Hero from '../components/Hero';
import { MediaCard } from '../components/Media';
import { useLoad } from '../hooks';
import type { Section } from '../types';

export function Row({ s, big }: { s: Section; big?: boolean }) {
  return (
    <section className="section" aria-label={s.title}>
      <div className="sh"><h2>{s.title}</h2><Link to={`/section/${s.key}`}>See all</Link></div>
      <div className={`row${big ? ' big' : ''}`}>{s.items.map((i) => <MediaCard key={i.id} item={i} big={big} />)}</div>
    </section>
  );
}

export default function Home() {
  const { data, error, loading } = useLoad(() => api<{ sections: Section[] }>('GET', '/v1/home'), []);
  const sections = data?.sections ?? [];
  const featured = sections.find((s) => s.key === 'latest_watch')?.items ?? [];

  return (
    <>
      {featured.length > 0 && <div className="herowrap"><Hero items={featured} /></div>}
      <div className="wrap page">
        {error && <div className="err" role="alert">{errorText(error)}</div>}
        {loading && !data && <div className="empty">Loading…</div>}
        {data && sections.length === 0 && <div className="empty">Nothing here yet. New videos will show up soon.</div>}
        {sections.map((s) => (s.key === 'latest_watch' ? <div key={s.key} className="only-small"><Row s={s} big /></div> : <Row key={s.key} s={s} />))}
      </div>
    </>
  );
}
