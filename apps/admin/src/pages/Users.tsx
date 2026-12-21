import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useDebounced, useLoad } from '../components/hooks';
import { ErrorBox, Loading, Pager } from '../components/ui';
import { dateOnly } from '../format';

interface U { id: string; mobile: string | null; email: string | null; name: string; status: string; created_at: string; sub: string | null }

export default function Users() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const q = useDebounced(search.trim());
  const { data, error, loading } = useLoad(() => api<{ items: U[] }>('GET', `/admin/users?search=${encodeURIComponent(q)}&page=${page}`), [q, page]);
  return (
    <>
      <div className="head">
        <h1>Users</h1>
        <input type="search" placeholder="Search name, mobile or email" aria-label="Search users" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} style={{ maxWidth: 320 }} />
      </div>
      <ErrorBox error={error} />
      <div className="card">
        {loading && !data ? <Loading /> : !data?.items.length ? <div className="empty">No users found</div> : (
          <table>
            <thead><tr><th>Name</th><th>Mobile / Email</th><th>Plan</th><th>Joined</th><th>Status</th><th /></tr></thead>
            <tbody>{data.items.map((u) => {
              const [plan, ends] = u.sub ? u.sub.split('|') : [null, null];
              return (
                <tr key={u.id}>
                  <td>{u.name || '—'}</td><td>{u.mobile ?? u.email}</td>
                  <td>{plan ? <><span className="pill dark">{plan}</span><span className="muted small">until {dateOnly(ends)}</span></> : <span className="muted">None</span>}</td>
                  <td>{dateOnly(u.created_at)}</td>
                  <td><span className={`pill ${u.status === 'active' ? 'ok' : 'bad'}`}>{u.status}</span></td>
                  <td><Link className="btn secondary small" to={`/users/${u.id}`}>View</Link></td>
                </tr>
              );
            })}</tbody>
          </table>
        )}
      </div>
      <Pager page={page} count={data?.items.length ?? 0} onPage={setPage} />
    </>
  );
}
