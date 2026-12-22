import { api } from '../api';
import { useLoad } from '../components/hooks';
import { ErrorBox, Loading } from '../components/ui';
import { dateTime, rupees } from '../format';

interface Dash {
  totalUsers: number; activeSubscriptions: number; newUsersThisWeek: number;
  newUsersByDay: { day: string; n: number }[];
  revenueWeekPaise: number; revenueMonthPaise: number;
  paymentMethods: { method: string; n: number; total: number }[];
  recentPayments: { id: string; amount_paise: number; method: string | null; paid_at: string; purpose: string; mobile: string | null; email: string | null }[];
}

const SHADES = ['#171a20', '#8e8e8e', '#c9cacb', '#5c5e62', '#e2e3e3'];

function Donut({ parts }: { parts: { label: string; n: number }[] }) {
  const total = parts.reduce((s, p) => s + p.n, 0) || 1;
  const R = 70, C = 2 * Math.PI * R;
  let off = 0;
  return (
    <div className="donutwrap">
      <svg width="190" height="190" viewBox="0 0 190 190" role="img" aria-label="Payment methods">
        <g transform="rotate(-90 95 95)">
          {parts.map((p, i) => {
            const len = (p.n / total) * C;
            const el = <circle key={p.label} cx="95" cy="95" r={R} fill="none" stroke={SHADES[i % SHADES.length]} strokeWidth="26" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-off} />;
            off += len;
            return el;
          })}
        </g>
      </svg>
      <div className="legend">
        {parts.map((p, i) => <div key={p.label}><span className="dot" style={{ background: SHADES[i % SHADES.length] }} /><span style={{ textTransform: 'capitalize' }}>{p.label}</span><span className="pct">{Math.round((p.n / total) * 100)}%</span></div>)}
      </div>
    </div>
  );
}

export default function Dashboard() {
  const { data, error, loading } = useLoad(() => api<Dash>('GET', '/admin/dashboard'), []);
  if (loading && !data) return <Loading />;
  if (!data) return <ErrorBox error={error} />;
  const max = Math.max(1, ...data.newUsersByDay.map((d) => d.n));
    return (
    <>
      <div className="head"><h1>Dashboard</h1></div>
      <ErrorBox error={error} />
      <div className="grid kpis">
        <div className="card kpi"><div className="label">Total users</div><div className="value">{data.totalUsers}</div></div>
        <div className="card kpi"><div className="label">New users (7 days)</div><div className="value">{data.newUsersThisWeek}</div></div>
        <div className="card kpi"><div className="label">Active subscriptions</div><div className="value">{data.activeSubscriptions}</div></div>
        <div className="card kpi"><div className="label">Revenue (7 days)</div><div className="value">{rupees(data.revenueWeekPaise)}</div></div>
        <div className="card kpi"><div className="label">Revenue (30 days)</div><div className="value">{rupees(data.revenueMonthPaise)}</div></div>
      </div>
      <div className="grid two">
        <div className="card">
          <h2>New users by day</h2>
          {data.newUsersByDay.length === 0 ? <div className="empty">No signups this week</div> : (
            <>
              <div className="bars" role="img" aria-label="New users per day">
                {data.newUsersByDay.map((d) => <div key={d.day} className="bar" style={{ height: `${(d.n / max) * 100}%` }}><span>{d.n}</span></div>)}
              </div>
              <div className="row" style={{ gap: 10, marginTop: 6 }}>{data.newUsersByDay.map((d) => <div key={d.day} className="bar-label">{d.day.slice(5)}</div>)}</div>
            </>
          )}
        </div>
        <div className="card">
          <h2>Payment methods</h2>
          {data.paymentMethods.length === 0 ? <div className="empty">No payments yet</div> : <Donut parts={data.paymentMethods.map((m) => ({ label: m.method, n: m.n }))} />}
        </div>
      </div>
      <div className="card flush tablewrap" style={{ marginTop: 16 }}>
        <h2 style={{ padding: '20px 20px 0' }}>Recent payments</h2>
        {data.recentPayments.length === 0 ? <div className="empty">No payments yet</div> : (
          <table>
            <thead><tr><th>User</th><th>Type</th><th>Method</th><th>Paid</th><th style={{ textAlign: 'right' }}>Amount</th></tr></thead>
            <tbody>{data.recentPayments.map((p) => (
              <tr key={p.id}><td>{p.mobile ?? p.email ?? '—'}</td><td>{p.purpose === 'plan' ? 'Plan' : 'Single item'}</td><td>{p.method ?? '—'}</td><td>{dateTime(p.paid_at)}</td><td style={{ textAlign: 'right' }}>{rupees(p.amount_paise)}</td></tr>
            ))}</tbody>
          </table>
        )}
      </div>
    </>
  );
}
