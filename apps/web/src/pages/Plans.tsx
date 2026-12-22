import { Icon } from '@zc/ui';
import { useNavigate } from 'react-router-dom';
import { api, errorText } from '../api';
import { useAuth } from '../auth';
import { rupees } from '../format';
import { useLoad } from '../hooks';
import type { Plan } from '../types';

const FEATURES: Record<string, string[]> = {
  A: ['All videos', 'Latest releases', 'One device at a time'],
  B: ['Everything in Plan A', 'All photos and posts'],
  C: ['Everything in Plan B', 'All behind the scenes'],
};

export default function Plans() {
  const nav = useNavigate();
  const { me } = useAuth();
  const { data, error, loading } = useLoad(() => api<{ items: Plan[] }>('GET', '/v1/plans'), []);
  return (
    <div className="wrap page">
      <div className="center"><h1 style={{ fontSize: 44, lineHeight: 52 + 'px' }}>Choose your plan</h1><p className="muted">One device at a time. Cancel anytime.</p></div>
      {error && <div className="err" role="alert" style={{ marginTop: 24 }}>{errorText(error)}</div>}
      {loading && !data && <div className="empty">Loading…</div>}
      <div className="plans">
        {data?.items.map((p) => (
          <div key={p.id} className={`plan${p.id === 'B' ? ' pop' : ''}`} aria-label={p.name}>
            <div className="muted">{p.name}{p.id === 'B' ? ' · Most popular' : ''}</div>
            <div className="price">{rupees(p.price_paise)} <small>/ {p.validity_days === 30 ? 'month' : `${p.validity_days} days`}</small></div>
            <ul>{(FEATURES[p.id] ?? [p.includes_videos && 'Videos', p.includes_photos && 'Photos', p.includes_bts && 'BTS'].filter(Boolean) as string[]).map((f) => <li key={f}><Icon name="check" size={18} />{f}</li>)}</ul>
            <button className={`btn block${p.id === 'B' ? '' : ' secondary'}`} onClick={() => nav(`/checkout?plan=${p.id}`)}>{me?.subscription?.planId === p.id ? `Renew ${p.name}` : `Choose ${p.name}`}</button>
          </div>
        ))}
      </div>
    </div>
  );
}
