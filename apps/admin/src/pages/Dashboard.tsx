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

export default function Dashboard() {
  const { data, error, loading } = useLoad(() => api<Dash>('GET', '/admin/dashboard'), []);
  if (loading && !data) return <Loading />;
  if (!data) return <ErrorBox error={error} />;
  const max = Math.max(1, ...data.newUsersByDay.map((d) => d.n));
  const totalMethods = data.paymentMethods.reduce((s, m) => s + m.n, 0);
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
          {data.paymentMethods.length === 0 ? <div className="empty">No payments yet</div> : (
            <table><tbody>
              {data.paymentMethods.map((m) => (
                <tr key={m.method}><td style={{ textTransform: 'capitalize' }}>{m.method}</td><td>{m.n} ({Math.round((m.n / totalMethods) * 100)}%)</td><td style={{ textAlign: 'right' }}>{rupees(m.total)}</td></tr>
              ))}
            </tbody></table>
          )}
        </div>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <h2>Recent payments</h2>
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
