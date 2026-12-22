import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, errorText } from '../../src/api';
import Hero from '../../src/components/Hero';
import { MediaCard } from '../../src/components/Media';
import { Empty, ErrorBox, Loading, T } from '../../src/components/ui';
import { useLoad } from '../../src/hooks';
import { C, MARGIN } from '../../src/theme';
import type { Section } from '../../src/types';

export function Row({ s, cardW }: { s: Section; cardW: number }) {
  return (
    <View accessibilityLabel={s.title} style={{ marginBottom: 28 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: MARGIN, marginBottom: 12 }}>
        <T size={20} weight="semi">{s.title}</T>
      </View>
      <FlatList horizontal data={s.items} keyExtractor={(i) => i.id} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: MARGIN, gap: 12 }}
        renderItem={({ item }) => <MediaCard item={item} width={cardW} />} />
    </View>
  );
}

export default function Home() {
  const inset = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [refreshing, setRefreshing] = useState(false);
  const { data, error, loading, reload } = useLoad(() => api<{ sections: Section[] }>('GET', '/v1/home'), []);
  const sections = data?.sections ?? [];
  const featured = sections.find((s) => s.key === 'latest_watch')?.items ?? [];
  const cardW = Math.min(260, Math.round(width * 0.62));
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingTop: inset.top + 8, paddingBottom: 24 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); reload(); setTimeout(() => setRefreshing(false), 600); }} />}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: MARGIN, marginBottom: 16 }}>
        <T size={13} weight="medium" color={C.ink2} style={{ letterSpacing: 4 }}>ZEROCONNECTION</T>
        <Pressable accessibilityLabel="Search" onPress={() => router.push('/search')} hitSlop={10}><T size={13} color={C.ink2}>Search</T></Pressable>
      </View>
      {error && <View style={{ paddingHorizontal: MARGIN }}><ErrorBox text={errorText(error)} /></View>}
      {loading && !data && <Loading />}
      {data && sections.length === 0 && <Empty text="Nothing here yet. New videos will show up soon." />}
      {featured.length > 0 && <Hero items={featured} />}
      <View style={{ height: 16 }} />
      {sections.filter((s) => s.key !== 'latest_watch').map((s) => <Row key={s.key} s={s} cardW={cardW} />)}
    </ScrollView>
  );
}
