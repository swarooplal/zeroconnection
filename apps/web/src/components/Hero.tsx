import { Icon } from '@zc/ui';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { duration } from '../format';
import type { Card } from '../types';

const SLIDE_MS = 9000;

function reducedMotion() {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export default function Hero({ items }: { items: Card[] }) {
  const nav = useNavigate();
  const [idx, setIdx] = useState(0);
  const [muted, setMuted] = useState(true);
  const [paused, setPaused] = useState(false);
  const slides = items.slice(0, 5);
  const n = slides.length;
  const cur = slides[idx % Math.max(1, n)];
  const vid = useRef<HTMLVideoElement>(null);

  useEffect(() => { if (idx >= n) setIdx(0); }, [n, idx]);
  useEffect(() => {
    if (n < 2 || paused) return;
    const t = window.setTimeout(() => setIdx((i) => (i + 1) % n), SLIDE_MS);
    return () => window.clearTimeout(t);
  }, [idx, n, paused]);
  useEffect(() => { if (vid.current) vid.current.muted = muted; }, [muted, idx]);

  if (!cur) return null;
  const canPlayInline = !!cur.previewUrl && !reducedMotion();
  const meta = [cur.language, duration(cur.durationSec)].filter(Boolean).join('  •  ');
  return (
    <section className="hero" aria-roledescription="carousel" aria-label="Featured" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <div className="stage" key={cur.id}>
        {cur.thumbnailUrl && <img src={cur.thumbnailUrl} alt="" />}
        {canPlayInline && <video ref={vid} src={cur.previewUrl!} poster={cur.thumbnailUrl ?? undefined} autoPlay muted={muted} loop playsInline preload="auto" aria-hidden="true" tabIndex={-1} />}
      </div>
      <div className="shade" />
      <div className="inner" aria-live="polite">
        <h1>{cur.title}</h1>
        <div className="meta">{meta}{cur.locked ? <span className="paidtag">PAID</span> : null}</div>
        {cur.description && <p className="desc">{cur.description}</p>}
        <div className="cta">
          <button className="btn onimage" onClick={() => nav(`/video/${cur.id}?play=1`)}><Icon name="play" size={18} />{cur.locked ? 'Unlock' : 'Play'}</button>
          <button className="btn glass" onClick={() => nav(`/video/${cur.id}`)}><Icon name="info" size={18} />More info</button>
        </div>
      </div>
      {canPlayInline && (
        <button className="roundbtn mute" onClick={() => setMuted((m) => !m)} aria-label={muted ? 'Unmute' : 'Mute'} aria-pressed={!muted}><Icon name={muted ? 'mute' : 'volume'} size={18} /></button>
      )}
      {n > 1 && (
        <div className="dots" role="tablist" aria-label="Featured videos">
          {slides.map((s, i) => <button key={s.id} role="tab" aria-selected={i === idx} className={i === idx ? 'on' : ''} aria-label={`Show ${s.title}`} onClick={() => setIdx(i)} />)}
        </div>
      )}
    </section>
  );
}
