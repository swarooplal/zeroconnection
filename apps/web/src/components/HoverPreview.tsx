import { Icon } from '@zc/ui';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { duration } from '../format';
import type { Card } from '../types';
import { Heart } from './Heart';

const canHover = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(hover: hover) and (pointer: fine) and (min-width: 900px)').matches;

/** Netflix-style hover card: opens after a short delay, plays a muted preview, offers Play / My List / Like. */
export function usePreview() {
  const [rect, setRect] = useState<DOMRect | null>(null);
  const open = useRef<number>();
  const close = useRef<number>();
  const clear = () => { window.clearTimeout(open.current); window.clearTimeout(close.current); };
  useEffect(() => clear, []);
  // The panel is fixed to the viewport, so it must never outlive the card it belongs to.
  useEffect(() => {
    if (!rect) return;
    const shut = () => { clear(); setRect(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') shut(); };
    window.addEventListener('scroll', shut, { capture: true, passive: true });
    window.addEventListener('wheel', shut, { passive: true });
    window.addEventListener('touchmove', shut, { passive: true });
    window.addEventListener('resize', shut);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('scroll', shut, { capture: true });
      window.removeEventListener('wheel', shut);
      window.removeEventListener('touchmove', shut);
      window.removeEventListener('resize', shut);
      window.removeEventListener('keydown', esc);
    };
  }, [rect]);
  return {
    rect,
    onEnter: (el: HTMLElement) => { if (!canHover()) return; clear(); open.current = window.setTimeout(() => setRect(el.getBoundingClientRect()), 380); },
    onLeave: () => { clear(); close.current = window.setTimeout(() => setRect(null), 120); },
    keep: () => { window.clearTimeout(close.current); },
    shut: () => { clear(); setRect(null); },
  };
}

export function PreviewPanel({ item, rect, keep, leave }: { item: Card; rect: DOMRect; keep: () => void; leave: () => void }) {
  const nav = useNavigate();
  const [liked, setLiked] = useState(!!item.liked);
  const [listed, setListed] = useState(!!item.inMyList);
  const [ready, setReady] = useState(false);
  const w = Math.max(rect.width * 1.3, 320);
  const left = Math.min(Math.max(12, rect.left + rect.width / 2 - w / 2), window.innerWidth - w - 12);
  const top = Math.max(72, rect.top - 28);
  const meta = [item.language, duration(item.durationSec)].filter(Boolean).join('  •  ');

  async function toggle(kind: 'like' | 'my-list') {
    const on = kind === 'like' ? !liked : !listed;
    (kind === 'like' ? setLiked : setListed)(on);
    try { await api(on ? 'PUT' : 'DELETE', `/v1/${item.type}/${item.id}/${kind}`); }
    catch { (kind === 'like' ? setLiked : setListed)(!on); }
  }
  const go = (play: boolean) => nav(item.type === 'bts' ? '/bts' : `/video/${item.id}${play ? '?play=1' : ''}`);

  return createPortal(
    <div className="peek" role="dialog" aria-label={`${item.title} preview`} style={{ left, top, width: w }} onMouseEnter={keep} onMouseLeave={leave}>
      <button className="media" onClick={() => go(false)} aria-label={`Open ${item.title}`}>
        {item.thumbnailUrl && <img src={item.thumbnailUrl} alt="" className={ready ? 'hide' : ''} />}
        {item.previewUrl && <video src={item.previewUrl} autoPlay muted loop playsInline preload="auto" onPlaying={() => setReady(true)} aria-hidden="true" tabIndex={-1} />}
        <div className="fade" />
        <b className="ttl">{item.title}</b>
      </button>
      <div className="body">
        <div className="btns">
          <button className="roundbtn solid" onClick={() => go(true)} aria-label={item.locked ? 'Unlock' : 'Play'}><Icon name={item.locked ? 'lock' : 'play'} size={18} /></button>
          <button className="roundbtn" onClick={() => toggle('my-list')} aria-pressed={listed} aria-label={listed ? 'Remove from My List' : 'Add to My List'}><Icon name={listed ? 'check' : 'plus'} size={18} /></button>
          <button className="roundbtn" onClick={() => toggle('like')} aria-pressed={liked} aria-label={liked ? 'Unlike' : 'Like'}><Heart on={liked} size={18} /></button>
          <button className="roundbtn more" onClick={() => go(false)} aria-label="More info"><Icon name="chevdown" size={18} /></button>
        </div>
        <div className="meta">{meta}{item.locked ? <span className="paidtag dark">PAID</span> : null}</div>
        {item.description && <p>{item.description}</p>}
      </div>
    </div>,
    document.body,
  );
}
