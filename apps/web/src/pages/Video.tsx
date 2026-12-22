import { Icon } from '@zc/ui';
import { useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ApiError, api, errorText } from '../api';
import { MediaCard } from '../components/Media';
import { UnlockSheet } from '../components/Unlock';
import { duration } from '../format';
import { useLoad } from '../hooks';
import { Heart } from '../components/Heart';
import type { Section, VideoDetail } from '../types';

export default function Video({ kind = 'video' }: { kind?: 'video' | 'bts' }) {
  const base = kind === 'bts' ? '/v1/bts' : '/v1/videos';
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const { data: v, setData, error, loading } = useLoad(() => api<VideoDetail>('GET', `${base}/${id}`), [id, kind]);
  const more = useLoad(() => api<{ sections: Section[] }>('GET', kind === 'bts' ? '/v1/bts/home' : '/v1/home'), [kind]);
  const [src, setSrc] = useState<string | null>(null);
  const [playErr, setPlayErr] = useState('');
  const [sheet, setSheet] = useState(false);
  const [busy, setBusy] = useState(false);
  const vid = useRef<HTMLVideoElement>(null);
  const lastSaved = useRef(0);

  useEffect(() => { setSrc(null); setPlayErr(''); setSheet(false); lastSaved.current = 0; }, [id]);

  async function play() {
    if (!v) return;
    if (v.locked) { setSheet(true); return; }
    setBusy(true); setPlayErr('');
    try { setSrc((await api<{ url: string }>('POST', `${base}/${id}/playback`)).url); }
    catch (e) { if (e instanceof ApiError && e.code === 'payment_required') setSheet(true); else setPlayErr(errorText(e)); }
    finally { setBusy(false); }
  }
  useEffect(() => { if (v && params.get('play') && !src) void play(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [v?.id]);

  function onLoaded() { if (vid.current && v && v.progressSec > 5 && v.progressSec < vid.current.duration - 5) vid.current.currentTime = v.progressSec; void vid.current?.play().catch(() => {}); }
  function save(force = false) {
    const el = vid.current; if (!el || !isFinite(el.duration)) return;
    const pos = Math.floor(el.currentTime);
    if (!force && Math.abs(pos - lastSaved.current) < 10) return;
    lastSaved.current = pos;
    void api('PUT', `/v1/${kind}/${id}/progress`, { positionSec: Math.min(pos, Math.floor(el.duration)), durationSec: Math.floor(el.duration) }).catch(() => {});
  }

  async function toggle(what: 'like' | 'my-list') {
    if (!v) return;
    const on = what === 'like' ? !v.liked : !v.inMyList;
    setData({ ...v, ...(what === 'like' ? { liked: on, likes: v.likes + (on ? 1 : -1) } : { inMyList: on }) }); // optimistic
    try { await api(on ? 'PUT' : 'DELETE', `/v1/${kind}/${id}/${what}`); }
    catch { setData(v); }
  }

  if (loading && !v) return <div className="wrap page"><div className="empty">Loading…</div></div>;
  if (!v) return <div className="wrap page"><div className="err" role="alert">{errorText(error)}</div><Link className="btn soft" to={kind === 'bts' ? '/bts' : '/'}>Back</Link></div>;
  const suggestions = [...new Map((more.data?.sections ?? []).flatMap((s) => s.items).filter((i) => i.id !== v.id).map((i) => [i.id, i])).values()].slice(0, 8);
  return (
    <div className="wrap page">
      <div className="detail">
        <div>
          <div className="player">
            {src ? <video ref={vid} src={src} controls controlsList="nodownload" playsInline onLoadedMetadata={onLoaded} onTimeUpdate={() => save()} onPause={() => save(true)} onEnded={() => save(true)} />
              : <>
                {v.thumbnailUrl && <img src={v.thumbnailUrl} alt="" />}
                <button className="playbtn" onClick={play} disabled={busy} aria-label={v.locked ? 'Subscribe to watch' : 'Play'}><Icon name={v.locked ? 'lock' : 'play'} size={28} /></button>
                {v.locked && <div className="lockmsg">Subscribe to watch</div>}
              </>}
          </div>
          {playErr && <div className="err" role="alert" style={{ marginTop: 12 }}>{playErr}</div>}
          <h1 style={{ marginTop: 20 }}>{v.title}</h1>
          <div className="muted small" style={{ marginTop: 4 }}>{[v.language, duration(v.durationSec), v.category].filter(Boolean).join(' · ')}</div>
          <div className="actions">
            <button className="btn soft" aria-pressed={v.liked} onClick={() => toggle('like')}><Heart on={!!v.liked} size={18} />{v.liked ? 'Liked' : 'Like'}</button>
            <button className="btn soft" aria-pressed={v.inMyList} onClick={() => toggle('my-list')}><Icon name={v.inMyList ? 'check' : 'plus'} size={18} />{v.inMyList ? 'In My List' : 'Add to My List'}</button>
          </div>
          {v.description && <p className="muted" style={{ margin: 0, maxWidth: 760 }}>{v.description}</p>}
        </div>
        {suggestions.length > 0 && (
          <aside className="side" aria-label="More like this">
            <h2>More like this</h2>
            {suggestions.map((i) => <Link key={i.id} to={`/${kind === 'bts' ? 'bts' : 'video'}/${i.id}`} className="mini"><div className="thumb">{i.thumbnailUrl ? <img src={i.thumbnailUrl} alt="" loading="lazy" /> : <div className="ph" />}</div><div><div className="t">{i.title}</div><div className="m small muted">{[i.language, duration(i.durationSec)].filter(Boolean).join(' · ')}</div></div></Link>)}
          </aside>
        )}
      </div>
      {sheet && <UnlockSheet type={kind} id={v.id} name={v.title} pricePaise={v.pricePaise} onClose={() => setSheet(false)} />}
    </div>
  );
}
