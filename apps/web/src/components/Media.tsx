import { Link } from 'react-router-dom';
import { PreviewPanel, usePreview } from './HoverPreview';
import { duration, timeLeft } from '../format';
import type { Card } from '../types';

export function Thumb({ src, paid, progress }: { src: string | null; paid?: boolean; progress?: number }) {
  return (
    <div className="thumb">
      {src ? <img src={src} alt="" loading="lazy" /> : <div className="ph" />}
      {paid && <span className="badge">PAID</span>}
      {progress !== undefined && progress > 0 && <div className="bar"><i style={{ width: `${Math.min(100, progress * 100)}%` }} /></div>}
    </div>
  );
}

export function MediaCard({ item, onOpen, big }: { item: Card; onOpen?: (c: Card) => void; big?: boolean }) {
  const meta = item.progressSec !== undefined ? timeLeft(item.durationSec, item.progressSec) : [item.language, duration(item.durationSec)].filter(Boolean).join(' · ');
  const inner = (
    <>
      <div className="thumb">
        {item.thumbnailUrl ? <img src={item.thumbnailUrl} alt="" loading="lazy" /> : <div className="ph" />}
        {item.locked && <span className="badge">PAID</span>}
        {item.progressSec !== undefined && item.durationSec > 0 && <div className="bar"><i style={{ width: `${Math.min(100, (item.progressSec / item.durationSec) * 100)}%` }} /></div>}
        {big && <div className="ov"><b>{item.title}</b><span>{meta}</span></div>}
      </div>
      {!big && <><div className="t">{item.title}</div><div className="m">{meta}</div></>}
    </>
  );
  const pv = usePreview();
  if (onOpen) return <button className="card" onClick={() => onOpen(item)} aria-label={item.title}>{inner}</button>;
  return (
    <>
      <Link className="card" to={`/${item.type === 'bts' ? 'bts' : 'video'}/${item.id}`} aria-label={item.title} onMouseEnter={(e) => pv.onEnter(e.currentTarget)} onMouseLeave={pv.onLeave} onClick={pv.shut}>{inner}</Link>
      {pv.rect && item.type === 'video' && <PreviewPanel item={item} rect={pv.rect} keep={pv.keep} leave={pv.onLeave} />}
    </>
  );
}
