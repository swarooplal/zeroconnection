import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { api } from '../api';
import { rupees } from '../format';
import { useLoad } from '../hooks';
import { C, R } from '../theme';
import type { Plan } from '../types';
import { Sheet } from './Sheet';
import { Button, T } from './ui';

export const includes = (p: Plan) => ['Videos', p.includes_photos && 'Photos', p.includes_bts && 'BTS'].filter(Boolean).join(' + ');
export const per = (p: Plan) => (p.validity_days === 30 ? 'month' : `${p.validity_days} days`);

/** "Subscribe to watch" (videos) and "Unlock" (photos, BTS). The server decides access; this only offers ways to pay. */
export function UnlockSheet({ type, id, name, pricePaise, onClose }: { type: 'video' | 'photo' | 'bts'; id: string; name: string; pricePaise: number | null; onClose: () => void }) {
  const { data } = useLoad(() => api<{ items: Plan[] }>('GET', '/v1/plans'), []);
  const [sel, setSel] = useState('B');
  const go = (path: string) => { onClose(); router.push(path as never); };
  return (
    <Sheet title={type === 'video' ? 'Subscribe to watch' : 'Unlock this'} onClose={onClose}>
      <T color={C.ink2} style={{ marginBottom: 14 }}>Pick a plan to {type === 'video' ? 'watch' : 'view'} {name || 'this'} and everything else on ZeroConnection.</T>
      {data?.items.map((p) => (
        <Pressable key={p.id} accessibilityRole="button" accessibilityState={{ selected: sel === p.id }} onPress={() => setSel(p.id)}
          style={{ borderWidth: sel === p.id ? 2 : 1, borderColor: sel === p.id ? C.ink : C.line, borderRadius: R.lg, padding: 14, marginBottom: 10 }}>
          <T weight="semi">{p.name}</T><T size={13} color={C.ink2}>{includes(p)} · {rupees(p.price_paise)} / {per(p)}</T>
        </Pressable>
      ))}
      <View style={{ gap: 10, marginTop: 6 }}>
        <Button label="Continue to payment" onPress={() => go(`/checkout?plan=${sel}`)} disabled={!data} />
        {pricePaise ? <Button kind="secondary" label={`Just this one for ${rupees(pricePaise)}`} onPress={() => go(`/checkout?item=${type}:${id}&name=${encodeURIComponent(name)}`)} /> : null}
      </View>
    </Sheet>
  );
}
