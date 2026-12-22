import { Icon } from '@zc/ui';
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ago, compact, rupees } from '../format';
import type { Photo } from '../types';
import { Comments } from './Comments';
import { Heart } from './Heart';

export function PhotoTile({ p, onOpen, rank }: { p: Photo; onOpen: () => void; rank?: boolean }) {
  const src = p.imageUrl ?? p.previewUrl ?? null;
  return (
    <button className={`ptile${p.locked ? ' locked' : ''}`} onClick={onOpen} aria-label={p.locked ? `${p.caption || 'Photo'} (locked)` : p.caption || 'Photo'}>
      {src ? <img src={src} alt="" loading="lazy" /> : <div className="ph" />}
      {p.locked && <span className="lockchip"><Icon name="lock" size={14} />{p.pricePaise ? rupees(p.pricePaise) : 'Locked'}</span>}
      {rank && p.rank ? <span className="sr">Rank {p.rank}</span> : null}
    </button>
  );
}

export function PhotoViewer({ list, index, onIndex, onClose, onLike, onUnlock, onShare, onCount }: {
  list: Photo[]; index: number; onIndex: (i: number) => void; onClose: () => void;
  onLike: (p: Photo) => void; onUnlock: (p: Photo) => void; onShare: () => void; onCount: (id: string, n: number) => void;
}) {
  const p = list[index];
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight' && index < list.length - 1) onIndex(index + 1);
      else if (e.key === 'ArrowLeft' && index > 0) onIndex(index - 1);
    };
    window.addEventListener('keydown', key);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', key); document.body.style.overflow = prev; };
  }, [index, list.length, onClose, onIndex]);
  if (!p) return null;
  const teaser = p.previewUrl ?? null;
  return createPortal(
    <div className="viewer" role="dialog" aria-modal="true" aria-label={p.caption || 'Photo'}>
      <button className="vclose roundbtn" onClick={onClose} aria-label="Close"><Icon name="x" size={20} /></button>
      <div className="vstage">
        {index > 0 && <button className="vnav prev roundbtn" onClick={() => onIndex(index - 1)} aria-label="Previous photo"><Icon name="chevdown" size={22} style={{ transform: 'rotate(90deg)' }} /></button>}
        {p.imageUrl ? <img key={p.id} src={p.imageUrl} alt={p.caption} /> : (
          <div className="vlocked" key={p.id}>
            {teaser ? <img src={teaser} alt="" /> : <div className="ph" />}
            <div className="lock">
              <Icon name="lock" size={30} /><div>Paid photo</div>
              <button className="btn onimage" onClick={() => onUnlock(p)}>Unlock{p.pricePaise ? ` · ${rupees(p.pricePaise)}` : ''}</button>
            </div>
          </div>
        )}
        {index < list.length - 1 && <button className="vnav next roundbtn" onClick={() => onIndex(index + 1)} aria-label="Next photo"><Icon name="chevdown" size={22} style={{ transform: 'rotate(-90deg)' }} /></button>}
      </div>
      <aside className="vside">
        <div className="who"><span className="avatar">{(p.postedAs || 'Z').charAt(0).toUpperCase()}</span><div><b>{p.postedAs || 'ZeroConnection'}</b><span className="small muted">{ago(p.createdAt)}</span></div></div>
        {p.caption && <p className="cap">{p.caption}</p>}
        <div className="acts">
          <button onClick={() => onLike(p)} aria-pressed={p.liked} aria-label={p.liked ? 'Unlike' : 'Like'}><Heart on={p.liked} size={22} />{compact(p.likes)}</button>
          <span className="cnt"><Icon name="comment" size={22} />{compact(p.comments)}</span>
          <button onClick={onShare} aria-label="Share"><Icon name="share" size={22} /></button>
        </div>
        <Comments photo={p} onCount={(n) => onCount(p.id, n)} />
      </aside>
    </div>,
    document.body,
  );
}
