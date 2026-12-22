import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, SEGMENT, uploadFile, type ContentRow, type ContentType } from '../api';
import { useAuth } from '../auth';
import { useLoad } from '../components/hooks';
import { ErrorBox, Field, Loading, Toggle } from '../components/ui';
import { paiseToRupeeInput, rupees, rupeesToPaise, dateTime } from '../format';

const LANGS = ['Tamil', 'Malayalam', 'Hindi'] as const;
const MAX_IMAGE = 10 * 1024 * 1024;

/** Reads the length of a video file in the browser. Never throws or hangs: resolves 0 if it cannot be read. */
export function readDuration(file: File, timeoutMs = 5000): Promise<number> {
  return new Promise((resolve) => {
    let url = '';
    let timer: ReturnType<typeof setTimeout> | undefined;
    const done = (n: number) => {
      clearTimeout(timer);
      if (url) URL.revokeObjectURL(url);
      resolve(n);
    };
    try {
      const v = document.createElement('video');
      url = URL.createObjectURL(file);
      v.preload = 'metadata';
      v.onloadedmetadata = () => done(Number.isFinite(v.duration) ? Math.round(v.duration) : 0);
      v.onerror = () => done(0);
      timer = setTimeout(() => done(0), timeoutMs);
      v.src = url;
    } catch {
      done(0);
    }
  });
}

/** A tiny (48px wide) JPEG of a photo. Locked photos show only this, so the full picture is never sent to people who have not paid. */
export async function makePreview(src: Blob): Promise<Blob | null> {
  try {
    if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return null;
    const bmp = await createImageBitmap(src);
    const w = 48;
    const h = Math.max(1, Math.round((bmp.height / bmp.width) * w));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(bmp, 0, 0, w, h);
    bmp.close?.();
    return await new Promise((res) => c.toBlob((b) => res(b), 'image/jpeg', 0.6));
  } catch { return null; }
}

/** Shows a picture of a chosen file (before upload) so the admin can verify it. */
function useObjectUrl(file: File | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file || typeof URL.createObjectURL !== 'function') { setUrl(null); return; }
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL?.(u);
  }, [file]);
  return url;
}

interface Form {
  title: string; description: string; language: string; category: string; posted_as: string;
  is_paid: boolean; price: string; flag_main: boolean; flag_trending: boolean; flag_latest: boolean; flag_hot: boolean; comments_enabled: boolean; top_rank: string;
}
const EMPTY: Form = { title: '', description: '', language: 'Tamil', category: '', posted_as: '', is_paid: false, price: '', flag_main: false, flag_trending: false, flag_latest: false, flag_hot: false, comments_enabled: true, top_rank: '' };

export function validate(type: ContentType, f: Form, hasFile: boolean, isNew: boolean): Record<string, string> {
  const e: Record<string, string> = {};
  if (!f.title.trim()) e.title = type === 'photo' ? 'Add a caption' : 'Add a title';
  if (f.is_paid && rupeesToPaise(f.price) === null) e.price = 'Enter a price between ₹1 and ₹1,00,000 (up to 2 decimals)';
  if (isNew && !hasFile) e.file = type === 'photo' ? 'Choose a photo' : 'Choose an MP4 video';
  return e;
}

export default function ContentForm({ type }: { type: ContentType }) {
  const seg = SEGMENT[type];
  const { id } = useParams();
  const isNew = !id;
  const nav = useNavigate();
  const { can } = useAuth();
  const [f, setF] = useState<Form>(EMPTY);
  const [file, setFile] = useState<File | null>(null);
  const [thumb, setThumb] = useState<File | null>(null);
  const thumbPreview = useObjectUrl(thumb);
  const filePreview = useObjectUrl(file);
  const [dur, setDur] = useState<number | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState('');
  const [pct, setPct] = useState(0);
  const [msg, setMsg] = useState('');
  const loaded = useRef(false);
  // If a later step (e.g. the upload) fails after the record exists, a retry must update it, not create a second one.
  const createdId = useRef<string | null>(null);

  const { data: row, loading, error: loadErr, reload } = useLoad(() => (id ? api<ContentRow>('GET', `/admin/${seg}/${id}`) : Promise.resolve(null)), [id, seg]);
  useEffect(() => {
    if (!row || loaded.current) return;
    loaded.current = true;
    setF({ title: row.title ?? row.caption ?? '', description: row.description ?? '', language: row.language ?? 'Tamil', category: row.category ?? '', posted_as: row.posted_as ?? '', is_paid: row.is_paid, price: paiseToRupeeInput(row.price_paise), flag_main: !!row.flag_main, flag_trending: row.flag_trending, flag_latest: row.flag_latest, flag_hot: row.flag_hot, comments_enabled: row.comments_enabled ?? true, top_rank: row.top_rank ? String(row.top_rank) : '' });
  }, [row]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((p) => ({ ...p, [k]: v }));
  const editor = can('content');
  const label = type === 'bts' ? 'BTS video' : type;

  async function onVideo(file: File | null) {
    setFile(file); setDur(null);
    if (file && type !== 'photo') setDur(await readDuration(file));
  }
  function onImage(file: File | null, setter: (f: File | null) => void) {
    if (file && file.size > MAX_IMAGE) { setErr(new Error('Image is larger than 10 MB')); return; }
    setErr(null); setter(file);
  }

  async function save(publish: boolean | null) {
    const v = validate(type, f, !!file, isNew);
    setErrors(v);
    if (Object.keys(v).length) return;
    setBusy(true); setErr(null); setMsg('');
    try {
      const body: Record<string, unknown> = { description: f.description, is_paid: f.is_paid, price_paise: f.is_paid ? rupeesToPaise(f.price) : null, flag_trending: f.flag_trending, flag_latest: f.flag_latest, flag_hot: f.flag_hot };
      if (type === 'photo') Object.assign(body, { caption: f.title.trim(), posted_as: f.posted_as, comments_enabled: f.comments_enabled, top_rank: f.top_rank ? Number(f.top_rank) : null });
      else Object.assign(body, { title: f.title.trim() });
      if (type === 'bts') body.top_rank = f.top_rank ? Number(f.top_rank) : null;
      if (type === 'video') Object.assign(body, { language: f.language, category: f.category, flag_main: f.flag_main });
      if (dur !== null && type !== 'photo') body.duration_sec = dur;

      setStage('Saving details…');
      let itemId = id ?? createdId.current;
      if (!itemId) {
        itemId = (await api<{ id: string }>('POST', `/admin/${seg}`, body)).id;
        createdId.current = itemId;
      } else await api('PATCH', `/admin/${seg}/${itemId}`, body);

      const uploads: [File, 'video' | 'thumb' | 'image'][] = [];
      if (file) uploads.push([file, type === 'photo' ? 'image' : 'video']);
      if (thumb) uploads.push([thumb, 'thumb']);
      for (const [fl, kind] of uploads) {
        const ext = fl.name.split('.').pop() ?? '';
        setStage(`Uploading ${kind === 'thumb' ? 'thumbnail' : kind}…`); setPct(0);
        const slot = await api<{ url: string }>('POST', `/admin/${seg}/${itemId}/upload-url`, { kind, ext });
        await uploadFile(slot.url, fl, setPct);
      }
      if (type === 'photo') {
        // The teaser shown on locked photos: made from the new file, or from the saved picture the first time an older photo is edited.
        try {
          let blob: Blob | null = null;
          if (file) blob = await makePreview(file);
          else if (row?.image_url && !row.has_preview) blob = await makePreview(await (await fetch(row.image_url)).blob());
          if (blob) {
            setStage('Uploading preview…'); setPct(0);
            const slot = await api<{ url: string }>('POST', `/admin/${seg}/${itemId}/upload-url`, { kind: 'preview', ext: 'jpg' });
            await uploadFile(slot.url, new File([blob], 'preview.jpg', { type: 'image/jpeg' }), setPct);
          }
        } catch { setMsg('Saved, but the locked-photo preview could not be made. Locked photos will show a plain lock.'); }
      }
      if (publish !== null) { setStage(publish ? 'Publishing…' : 'Saving draft…'); await api('POST', `/admin/${seg}/${itemId}/publish`, { published: publish }); }
      if (isNew) { nav(`/${seg}`); return; }
      setFile(null); setThumb(null); setMsg('Saved');
      loaded.current = false; reload();
    } catch (e) {
      setErr(e);
    } finally { setBusy(false); setStage(''); }
  }

  if (!isNew && loading && !row) return <Loading />;
  if (!isNew && !row) return <ErrorBox error={loadErr} />;
  const published = row?.status === 'published';
  return (
    <>
      <div className="head"><div><Link to={`/${seg}`} className="muted small">← Back</Link><h1>{isNew ? `Upload ${label}` : `Edit ${label}`}</h1></div>
        {!isNew && <span className={`pill ${published ? 'ok' : 'warn'}`}>{published ? 'Published' : 'Draft'}</span>}</div>
      {!editor && <div className="err">You can view this but not change it.</div>}
      {msg && <div className="ok-msg" role="status">{msg}</div>}
      <ErrorBox error={err} />
      <fieldset disabled={!editor || busy} style={{ border: 0, padding: 0, margin: 0 }}>
        <div className="grid two">
          <div className="card">
            <h2>Details</h2>
            <Field label={type === 'photo' ? 'Caption' : 'Title'}><input type="text" value={f.title} maxLength={type === 'photo' ? 300 : 200} onChange={(e) => set('title', e.target.value)} aria-invalid={!!errors.title} />{errors.title && <span className="small" style={{ color: 'var(--bad)' }}>{errors.title}</span>}</Field>
            <Field label="Description"><textarea value={f.description} maxLength={5000} onChange={(e) => set('description', e.target.value)} /></Field>
            {type === 'video' && <>
              <Field label="Language"><select value={f.language} onChange={(e) => set('language', e.target.value)}>{LANGS.map((l) => <option key={l}>{l}</option>)}</select></Field>
              <Field label="Category"><input type="text" value={f.category} maxLength={80} onChange={(e) => set('category', e.target.value)} /></Field>
            </>}
            {type === 'photo' && <Field label="Posted as"><input type="text" value={f.posted_as} maxLength={80} onChange={(e) => set('posted_as', e.target.value)} /></Field>}
          </div>
          <div className="card">
            <h2>{type === 'photo' ? 'Photo' : 'Files'}</h2>
            {!isNew && type === 'photo' && row?.image_url && <img src={row.image_url} alt="Current" style={{ maxWidth: '100%', maxHeight: 220, borderRadius: 6, marginBottom: 12 }} />}
            <Field label={type === 'photo' ? (isNew ? 'Photo (JPG, PNG or WebP)' : 'Replace photo') : (isNew ? 'Video (MP4)' : `Replace video${row?.has_video ? '' : ' — none uploaded yet'}`)}>
              <input type="file" accept={type === 'photo' ? 'image/jpeg,image/png,image/webp' : 'video/mp4'} aria-label="Main file" onChange={(e) => type === 'photo' ? onImage(e.target.files?.[0] ?? null, setFile) : onVideo(e.target.files?.[0] ?? null)} />
              {errors.file && <span className="small" style={{ color: 'var(--bad)' }}>{errors.file}</span>}
            </Field>
            {file && type === 'photo' && filePreview && <img src={filePreview} alt="New photo preview" style={{ maxWidth: '100%', maxHeight: 220, borderRadius: 6, marginBottom: 12 }} />}
            {file && type !== 'photo' && filePreview && <video src={filePreview} controls muted preload="metadata" style={{ width: '100%', maxHeight: 220, borderRadius: 6, background: '#000', marginBottom: 8 }} />}
            {file && type !== 'photo' && <p className="muted small">{file.name} · {(file.size / 1048576).toFixed(1)} MB{dur ? ` · ${Math.floor(dur / 60)}m ${dur % 60}s` : ''}</p>}
            {type !== 'photo' && !thumb && !isNew && row?.thumb_url && <div style={{ marginBottom: 8 }}><div className="small muted">Current thumbnail</div><img src={row.thumb_url} alt="Current thumbnail" style={{ width: 160, aspectRatio: '16 / 9', objectFit: 'cover', borderRadius: 6, background: 'var(--raised)' }} /></div>}
            {type !== 'photo' && !thumb && !isNew && !row?.thumb_url && <p className="small muted">No thumbnail yet. Choose one below.</p>}
            {type !== 'photo' && thumbPreview && <div style={{ marginBottom: 8 }}><div className="small muted">New thumbnail (not saved yet)</div><img src={thumbPreview} alt="New thumbnail preview" style={{ width: 160, aspectRatio: '16 / 9', objectFit: 'cover', borderRadius: 6, background: 'var(--raised)' }} /></div>}
            {type !== 'photo' && <Field label="Thumbnail (JPG, PNG or WebP)"><input type="file" accept="image/jpeg,image/png,image/webp" aria-label="Thumbnail" onChange={(e) => onImage(e.target.files?.[0] ?? null, setThumb)} /></Field>}
            {busy && <div aria-live="polite"><div className="small">{stage}</div><div className="progress"><div style={{ width: `${pct}%` }} /></div></div>}
          </div>
        </div>
        <div className="grid two" style={{ marginTop: 16 }}>
          <div className="card">
            <h2>Access</h2>
            <Toggle label="Paid" hint={`Free items are open to everyone. Paid ${type === 'video' ? 'videos need a plan or a purchase' : type === 'photo' ? 'photos need Plan B or C, or a purchase' : 'items need Plan C, or a purchase'}.`} checked={f.is_paid} onChange={(v) => set('is_paid', v)} />
            {f.is_paid && <Field label="Price (₹)"><input type="text" inputMode="decimal" value={f.price} placeholder="49" onChange={(e) => set('price', e.target.value)} aria-invalid={!!errors.price} />{errors.price && <span className="small" style={{ color: 'var(--bad)' }}>{errors.price}</span>}</Field>}
          </div>
          <div className="card">
            <h2>Where it appears</h2>
            {type === 'video' && <Toggle label="Latest watch (main)" checked={f.flag_main} onChange={(v) => set('flag_main', v)} />}
            <Toggle label="Trending" checked={f.flag_trending} onChange={(v) => set('flag_trending', v)} />
            <Toggle label="Latest" checked={f.flag_latest} onChange={(v) => set('flag_latest', v)} />
            <Toggle label="Hot" checked={f.flag_hot} onChange={(v) => set('flag_hot', v)} />
            {type === 'photo' && <Toggle label="Allow comments" checked={f.comments_enabled} onChange={(v) => set('comments_enabled', v)} />}
            {type !== 'video' && (
              <Field label="Top 10 position">
                <select value={f.top_rank} onChange={(e) => set('top_rank', e.target.value)} aria-label="Top 10 position">
                  <option value="">Not in Top 10</option>
                  {Array.from({ length: 10 }, (_, i) => <option key={i + 1} value={String(i + 1)}>{`#${i + 1}`}</option>)}
                </select>
                <span className="small muted">Shown in the ranked Top 10 row with a big number. Using a number that is taken moves it from the other item.</span>
              </Field>
            )}
          </div>
        </div>
        {editor && (
          <div className="row" style={{ marginTop: 16 }}>
            <button className="btn" onClick={() => save(true)}>{published ? 'Save changes' : 'Publish'}</button>
            {!published && <button className="btn secondary" onClick={() => save(null)}>Save as draft</button>}
            {published && <button className="btn secondary" onClick={() => save(false)}>Unpublish</button>}
          </div>
        )}
      </fieldset>
      {!isNew && type === 'photo' && id && <PhotoEngagement id={id} canEdit={editor} />}
      {!isNew && row && <p className="muted small" style={{ marginTop: 16 }}>Created {dateTime(row.created_at)}{row.views != null ? ` · ${row.views} views` : ''}{row.is_paid ? ` · ${rupees(row.price_paise)}` : ''}</p>}
    </>
  );
}

interface Eng { likes: { id: string; name: string; mobile: string | null; email: string | null; created_at: string }[]; comments: { id: string; body: string; name: string; mobile: string | null; created_at: string }[] }

function PhotoEngagement({ id, canEdit }: { id: string; canEdit: boolean }) {
  const { data, error, reload } = useLoad(() => api<Eng>('GET', `/admin/photos/${id}/engagement`), [id]);
  const [err, setErr] = useState<unknown>(null);
  async function remove(cid: string) {
    setErr(null);
    try { await api('DELETE', `/admin/comments/${cid}`); reload(); } catch (e) { setErr(e); }
  }
  return (
    <div className="grid two" style={{ marginTop: 16 }}>
      <div className="card">
        <h2>Comments {data ? `(${data.comments.length})` : ''}</h2>
        <ErrorBox error={error ?? err} />
        {!data ? <Loading /> : data.comments.length === 0 ? <div className="empty">No comments</div> : data.comments.map((c) => (
          <div key={c.id} className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', padding: '8px 0', borderBottom: '1px solid var(--line)', flexWrap: 'nowrap' }}>
            <div><strong>{c.name || c.mobile || 'User'}</strong> <span className="muted small">{dateTime(c.created_at)}</span><div style={{ overflowWrap: 'anywhere' }}>{c.body}</div></div>
            {canEdit && <button className="btn danger small" onClick={() => remove(c.id)} aria-label={`Delete comment by ${c.name || c.mobile || 'user'}`}>Delete</button>}
          </div>
        ))}
      </div>
      <div className="card">
        <h2>Likes {data ? `(${data.likes.length})` : ''}</h2>
        {!data ? <Loading /> : data.likes.length === 0 ? <div className="empty">No likes yet</div> : data.likes.map((l) => (
          <div key={l.id} className="row" style={{ justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid var(--line)' }}><span>{l.name || l.mobile || l.email}</span><span className="muted small">{dateTime(l.created_at)}</span></div>
        ))}
      </div>
    </div>
  );
}
