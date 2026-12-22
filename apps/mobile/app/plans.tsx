import { router } from 'expo-router';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, errorText } from '../src/api';
import { useAuth } from '../src/auth';
import { Icon } from '../src/components/Icon';
import { Button, ErrorBox, Loading, T } from '../src/components/ui';
import { rupees } from '../src/format';
import { useLoad } from '../src/hooks';
import { C, MARGIN, R } from '../src/theme';
import type { Plan } from '../src/types';

const FEATURES: Record<string, string[]> = {
  A: ['All videos', 'Latest releases', 'One device at a time'],
  B: ['Everything in Plan A', 'All photos and posts'],
  C: ['Everything in Plan B', 'All behind the scenes'],
};

export default function Plans() {
  const inset = useSafeAreaInsets();
  const { me } = useAuth();
  const { data, error, loading } = useLoad(() => api<{ items: Plan[] }>('GET', '/v1/plans'), []);
  return (
    <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={{ padding: MARGIN, paddingBottom: inset.bottom + 24 }}>
      <View style={{ alignItems: 'flex-end' }}><Pressable accessibilityLabel="Close" onPress={() => router.back()} hitSlop={10}><Icon name="x" size={24} /></Pressable></View>
      <T size={32} weight="semi" style={{ textAlign: 'center' }}>Choose your plan</T>
      <T color={C.ink2} style={{ textAlign: 'center', marginBottom: 24 }}>One device at a time. Cancel anytime.</T>
      <ErrorBox text={error ? errorText(error) : null} />
      {loading && !data && <Loading />}
      {data?.items.map((p) => (
        <View key={p.id} accessibilityLabel={p.name} style={{ borderWidth: p.id === 'B' ? 2 : 1, borderColor: p.id === 'B' ? C.ink : C.line, borderRadius: R.lg, padding: 20, marginBottom: 16 }}>
          <T color={C.ink2}>{p.name}{p.id === 'B' ? ' · Most popular' : ''}</T>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6, marginVertical: 6 }}>
            <T size={36} weight="semi">{rupees(p.price_paise)}</T><T color={C.ink2}>/ {p.validity_days === 30 ? 'month' : `${p.validity_days} days`}</T>
          </View>
          {(FEATURES[p.id] ?? []).map((f) => <View key={f} style={{ flexDirection: 'row', gap: 10, alignItems: 'center', marginVertical: 4 }}><Icon name="check" size={18} /><T>{f}</T></View>)}
          <Button style={{ marginTop: 14 }} kind={p.id === 'B' ? 'primary' : 'secondary'} label={me?.subscription?.planId === p.id ? `Renew ${p.name}` : `Choose ${p.name}`} onPress={() => router.replace(`/checkout?plan=${p.id}`)} />
        </View>
      ))}
    </ScrollView>
  );
}
