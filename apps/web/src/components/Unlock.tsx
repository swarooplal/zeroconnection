import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { rupees } from '../format';
import { useLoad } from '../hooks';
import type { Plan } from '../types';
import { Modal } from './Modal';

const includes = (p: Plan) => ['Videos', p.includes_photos && 'Photos', p.includes_bts && 'BTS'].filter(Boolean).join(' + ');

/**
 * "Subscribe to watch" (videos) and "Unlock" (photos, BTS). The server decides access; this only offers ways to pay.
 * A single paid item can be bought alone (pay-per-item), or the person can pick a plan.
 */
export function UnlockSheet({ type, id, name, pricePaise, onClose }: { type: 'video' | 'photo' | 'bts'; id: string; name: string; pricePaise: number | null; onClose: () => void }) {
  const nav = useNavigate();
  const { data } = useLoad(() => api<{ items: Plan[] }>('GET', '/v1/plans'), []);
  const [sel, setSel] = useState<string>('B');
  const verb = type === 'video' ? 'watch' : 'view';
  return (
    <Modal title={type === 'video' ? 'Subscribe to watch' : 'Unlock this'} onClose={onClose}>
      <p>Pick a plan to {verb} {name ? <b>{name}</b> : 'this'} and everything else on ZeroConnection.</p>
      {data?.items.map((p) => (
        <button key={p.id} className={`opt${sel === p.id ? ' sel' : ''}`} onClick={() => setSel(p.id)} aria-pressed={sel === p.id}>
          <b>{p.name}</b><span>{includes(p)} · {rupees(p.price_paise)} / {p.validity_days === 30 ? 'month' : `${p.validity_days} days`}</span>
        </button>
      ))}
      <button className="btn block" onClick={() => nav(`/checkout?plan=${sel}`)} disabled={!data}>Continue to payment</button>
      {pricePaise ? <button className="btn secondary block" style={{ marginTop: 10 }} onClick={() => nav(`/checkout?item=${type}:${id}&name=${encodeURIComponent(name)}`)}>Just this one for {rupees(pricePaise)}</button> : null}
    </Modal>
  );
}
