import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, SEGMENT, type ContentRow, type ContentType } from '../api';
import { useAuth } from '../auth';
import { useLoad } from '../components/hooks';
import { Confirm, ErrorBox, Loading, Pager } from '../components/ui';
import { duration, rupees } from '../format';

const TITLES: Record<ContentType, string> = { video: 'Videos', photo: 'Photos', bts: 'Behind the scenes' };
const FILTERS: Record<ContentType, string[]> = {
  video: ['all', 'trending', 'main', 'latest', 'hot', 'draft', 'paid'],
  photo: ['all', 'trending', 'latest', 'hot', 'draft', 'paid'],
  bts: ['all', 'trending', 'latest', 'hot', 'draft', 'paid'],
};
export const nameOf = (r: ContentRow) => r.title ?? r.caption ?? '(untitled)';

export default function ContentList({ type }: { type: ContentType }) {
  const seg = SEGMENT[type];
  const { can } = useAuth();
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const { data, error, loading, reload } = useLoad(() => api<{ items: ContentRow[]; total: number }>('GET', `/admin/${seg}?filter=${filter}&page=${page}&limit=${limit}`), [seg, filter, page, limit]);
  const [err, setErr] = useState<unknown>(null);
  const [del, setDel] = useState<ContentRow | null>(null);
  const [busy, setBusy] = useState(false);
  const editor = can('content');

  async function act(fn: () => Promise<unknown>) {
    setBusy(true); setErr(null);
    try { await fn(); reload(); } catch (e) { setErr(e); } finally { setBusy(false); setDel(null); }
  }

  return (
    <>
      <div className="head">
        <h1>{TITLES[type]}</h1>
        {editor && <Link className="btn" to={`/${seg}/new`}>Upload {type === 'bts' ? 'BTS' : type}</Link>}
      </div>
      <div className="tabs" role="tablist">
        {FILTERS[type].map((f) => <button key={f} role="tab" aria-selected={filter === f} className={`tab ${filter === f ? 'on' : ''}`} onClick={() => { setFilter(f); setPage(1); }} style={{ textTransform: 'capitalize' }}>{f}</button>)}
      </div>
      <ErrorBox error={error ?? err} />
      <div className="card">
        {loading && !data ? <Loading /> : !data?.items.length ? <div className="empty">Nothing here yet</div> : (
          <table>
            <thead><tr><th /><th>{type === 'photo' ? 'Caption' : 'Title'}</th>{type === 'video' && <th>Language</th>}{type !== 'photo' && <th>Length</th>}<th>Placement</th><th>Access</th><th>Status</th>{editor && <th />}</tr></thead>
            <tbody>{data.items.map((r) => (
              <tr key={r.id}>
                <td>{r.thumb_url ? <img className="thumb" src={r.thumb_url} alt="" /> : <div className="thumb" />}</td>
                <td><Link to={`/${seg}/${r.id}`}><strong>{nameOf(r)}</strong></Link></td>
                {type === 'video' && <td>{r.language}</td>}
                {type !== 'photo' && <td>{duration(r.duration_sec ?? 0)}</td>}
                <td>{[r.top_rank ? `Top ${r.top_rank}` : null, r.flag_main && 'Main', r.flag_trending && 'Trending', r.flag_latest && 'Latest', r.flag_hot && 'Hot'].filter(Boolean).map((x) => <span key={String(x)} className="pill">{x}</span>)}</td>
                <td>{r.is_paid ? <span className="pill dark">{rupees(r.price_paise)}</span> : <span className="pill">Free</span>}</td>
                <td><span className={`pill ${r.status === 'published' ? 'ok' : 'warn'}`}>{r.status === 'published' ? 'Published' : 'Draft'}</span></td>
                {editor && <td><div className="row" style={{ flexWrap: 'nowrap' }}>
                  <button className="btn secondary small" disabled={busy} onClick={() => act(() => api('POST', `/admin/${seg}/${r.id}/publish`, { published: r.status !== 'published' }))}>{r.status === 'published' ? 'Unpublish' : 'Publish'}</button>
                  <button className="btn danger small" disabled={busy} onClick={() => setDel(r)}>Delete</button>
                </div></td>}
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>
      <Pager page={page} total={data?.total ?? 0} limit={limit} onPage={setPage} onLimit={(n) => { setLimit(n); setPage(1); }} />
      {del && <Confirm title={`Delete "${nameOf(del)}"?`} body="This removes it for all customers, along with their likes, list entries and progress. It cannot be undone." busy={busy} onCancel={() => setDel(null)} onConfirm={() => act(() => api('DELETE', `/admin/${seg}/${del.id}`))} />}
    </>
  );
}
