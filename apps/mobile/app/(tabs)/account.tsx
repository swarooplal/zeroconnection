import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, errorText } from '../../src/api';
import { useAuth } from '../../src/auth';
import { MediaCard } from '../../src/components/Media';
import { Button, Empty, ErrorBox, Loading, Tabs, T } from '../../src/components/ui';
import { dateOnly } from '../../src/format';
import { useLoad } from '../../src/hooks';
import { C, F, MARGIN, R } from '../../src/theme';
import type { Card } from '../../src/types';

export default function Account() {
  const inset = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { me, reload, logout } = useAuth();
  const [name, setName] = useState(me?.user.name ?? '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  const [tab, setTab] = useState<'list' | 'likes'>('list');
  const items = useLoad(() => api<{ items: Card[] }>('GET', tab === 'list' ? '/v1/me/my-list' : '/v1/me/likes'), [tab]);
  useEffect(() => { if (me) setName(me.user.name); }, [me]);
  if (!me) return null;
  const sub = me.subscription;
  const gw = Math.floor((width - MARGIN * 2 - 12) / 2);
  async function save() {
    setBusy(true); setMsg(''); setErr('');
    try { await api('PATCH', '/v1/me', { name: name.trim(), language: me!.user.language }); await reload(); setMsg('Saved'); } catch (x) { setErr(errorText(x)); } finally { setBusy(false); }
  }
  return (
    <ScrollView contentContainerStyle={{ padding: MARGIN, paddingTop: inset.top + 12, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
      <T size={30} weight="semi" style={{ marginBottom: 16 }}>Account</T>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 20 }}>
        <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center' }}><T size={22} weight="semi">{(me.user.name || 'U').trim().charAt(0).toUpperCase()}</T></View>
        <View><T weight="semi">{me.user.name || 'Your name'}</T><T size={13} color={C.ink2}>{me.user.mobile ?? me.user.email ?? ''}</T></View>
      </View>
      <View style={{ backgroundColor: sub ? C.ink : C.surface, borderRadius: R.lg, padding: 16, marginBottom: 20 }}>
        <T weight="semi" color={sub ? '#fff' : C.ink}>{sub ? sub.planName : 'No active plan'}</T>
        <T size={13} color={sub ? 'rgba(255,255,255,.8)' : C.ink2}>{sub ? `Active until ${dateOnly(sub.endsAt)}` : 'Choose a plan to watch everything.'}</T>
        <Button kind={sub ? 'glass' : 'primary'} label={sub ? 'Renew or change plan' : 'Choose a plan'} onPress={() => router.push('/plans')} style={{ marginTop: 12, minHeight: 44 }} />
      </View>
      <T size={18} weight="semi" style={{ marginBottom: 8 }}>Edit profile</T>
      <ErrorBox text={err} />{msg ? <T color="#1f7a3d" style={{ marginBottom: 8 }}>{msg}</T> : null}
      <T size={13} color={C.ink2} style={{ marginBottom: 4 }}>Full name</T>
      <TextInput accessibilityLabel="Full name" value={name} onChangeText={setName} maxLength={80} style={{ borderWidth: 1, borderColor: C.line, borderRadius: R.md, paddingHorizontal: 12, minHeight: 48, fontFamily: F.regular, fontSize: 16, marginBottom: 12 }} />
      <Button label="Save changes" onPress={save} busy={busy} disabled={!name.trim()} />
      <T size={18} weight="semi" style={{ marginTop: 28, marginBottom: 12 }}>My list and likes</T>
      <Tabs value={tab} onChange={setTab} options={[{ key: 'list', label: 'My list' }, { key: 'likes', label: 'Likes' }]} />
      {items.loading && !items.data && <Loading />}
      {items.data && items.data.items.length === 0 && <Empty text={tab === 'list' ? 'Videos you add to My List show up here.' : 'Videos you like show up here.'} />}
      {items.data && items.data.items.length > 0 && (
        <FlatList scrollEnabled={false} data={items.data.items} numColumns={2} keyExtractor={(i) => i.type + i.id} columnWrapperStyle={{ gap: 12, marginBottom: 16 }} renderItem={({ item }) => <MediaCard item={item} width={gw} />} />
      )}
      <Button kind="secondary" label="Sign out" onPress={() => void logout()} style={{ marginTop: 24 }} />
    </ScrollView>
  );
}
