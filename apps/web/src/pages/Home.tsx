import { Icon } from '@zc/ui';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, errorText } from '../api';
import { MediaCard } from '../components/Media';
import { duration } from '../format';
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
  const nav = useNavigate();
  const { data, error, loading } = useLoad(() => api<{ sections: Section[] }>('GET', '/v1/home'), []);
  const [idx, setIdx] = useState(0);
  const sections = data?.sections ?? [];
  const featured = sections.find((s) => s.key === 'latest_watch')?.items ?? [];
  useEffect(() => { if (featured.length < 2) return; const t = setInterval(() => setIdx((i) => (i + 1) % featured.length), 6000); return () => clearInterval(t); }, [featured.length]);
  const hero = featured[idx % Math.max(1, featured.length)];

  return (
    <>
      {hero && (
        <div className="hero" aria-label="Featured">
          {hero.thumbnailUrl && <img src={hero.thumbnailUrl} alt="" />}
          <div className="shade" />
          <div className="inner">
            <h1>{hero.title}</h1>
            <div className="meta">{[hero.language, duration(hero.durationSec)].filter(Boolean).join(' · ')}</div>
            <div className="row" style={{ margin: 0, padding: 0, justifyContent: 'center', overflow: 'visible' }}>
              <button className="btn onimage" onClick={() => nav(`/video/${hero.id}?play=1`)} style={{ minWidth: 160 }}><Icon name="play" size={16} />Watch now</button>
              <button className="btn onimage" onClick={() => nav(`/video/${hero.id}`)} style={{ minWidth: 160 }}>Details</button>
            </div>
          </div>
          {featured.length > 1 && <div className="dots">{featured.map((f, i) => <button key={f.id} className={i === idx ? 'on' : ''} aria-label={`Show ${f.title}`} onClick={() => setIdx(i)} />)}</div>}
        </div>
      )}
      <div className="wrap page">
        {error && <div className="err" role="alert">{errorText(error)}</div>}
        {loading && !data && <div className="empty">Loading…</div>}
        {data && sections.length === 0 && <div className="empty">Nothing here yet. New videos will show up soon.</div>}
        {sections.map((s) => (s.key === 'latest_watch' ? <div key={s.key} className="only-small"><Row s={s} big /></div> : <Row key={s.key} s={s} />))}
      </div>
    </>
  );
}
