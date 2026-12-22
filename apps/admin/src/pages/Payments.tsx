import { useState } from 'react';
import { api } from '../api';
import { useLoad } from '../components/hooks';
import { ErrorBox, Loading, Pager } from '../components/ui';
import { dateTime, rupees } from '../format';

interface P { id: string; amount_paise: number; method: string | null; status: string; purpose: string; plan_id: string | null; item_type: string | null; created_at: string; paid_at: string | null; mobile: string | null; email: string | null }

export default function Payments() {
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const { data, error, loading } = useLoad(() => api<{ items: P[]; total: number }>('GET', `/admin/payments?page=${page}&limit=${limit}`), [page, limit]);
  return (
    <>
      <div className="head"><h1>Payments</h1></div>
      <ErrorBox error={error} />
      <div className="card">
        {loading && !data ? <Loading /> : !data?.items.length ? <div className="empty">No payments yet</div> : (
          <table>
            <thead><tr><th>Date</th><th>User</th><th>For</th><th>Method</th><th>Status</th><th style={{ textAlign: 'right' }}>Amount</th></tr></thead>
            <tbody>{data.items.map((p) => (
              <tr key={p.id}><td>{dateTime(p.paid_at ?? p.created_at)}</td><td>{p.mobile ?? p.email ?? '—'}</td>
                <td>{p.purpose === 'plan' ? `Plan ${p.plan_id}` : `Single ${p.item_type}`}</td><td>{p.method ?? '—'}</td>
                <td><span className={`pill ${p.status === 'paid' ? 'ok' : p.status === 'failed' ? 'bad' : ''}`}>{p.status}</span></td><td style={{ textAlign: 'right' }}>{rupees(p.amount_paise)}</td></tr>
            ))}</tbody>
          </table>
        )}
      </div>
      <Pager page={page} total={data?.total ?? 0} limit={limit} onPage={setPage} onLimit={(n) => { setLimit(n); setPage(1); }} />
    </>
  );
}
