import { router } from 'expo-router';
import { memo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { errorText } from '../../src/api';
import { useSWR } from '../../src/cache';
import { HRow } from '../../src/components/HRow';
import Hero from '../../src/components/Hero';
import { MediaCard } from '../../src/components/Media';
import { Empty, ErrorBox, Loading, T } from '../../src/components/ui';
import { C, MARGIN } from '../../src/theme';
import type { Section } from '../../src/types';

const Row = memo(function Row({ s, cardW }: { s: Section; cardW: number }) {
  return (
    <View accessibilityLabel={s.title} style={{ marginBottom: 28 }}>
      <T size={20} weight="semi" style={{ paddingHorizontal: MARGIN, marginBottom: 12 }}>{s.title}</T>
      <HRow>{s.items.map((i) => <MediaCard key={i.id} item={i} width={cardW} />)}</HRow>
    </View>
  );
});

export default function Home() {
  const inset = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [refreshing, setRefreshing] = useState(false);
  const { data, error, loading, reload } = useSWR<{ sections: Section[] }>('/v1/home');
  const sections = data?.sections ?? [];
  const featured = sections.find((s) => s.key === 'latest_watch')?.items ?? [];
  const cardW = Math.min(260, Math.round(width * 0.62));
  return (
    <ScrollView style={{ flex: 1 }} nestedScrollEnabled contentContainerStyle={{ paddingTop: inset.top + 8, paddingBottom: 24 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); reload(); setTimeout(() => setRefreshing(false), 700); }} />}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: MARGIN, marginBottom: 16 }}>
        <T size={13} weight="medium" color={C.ink2} style={{ letterSpacing: 4 }}>ZEROCONNECTION</T>
        <Pressable accessibilityLabel="Search" onPress={() => router.push('/search')} hitSlop={12}><T size={14} weight="medium" color={C.ink}>Search</T></Pressable>
      </View>
      {error && !data && <View style={{ paddingHorizontal: MARGIN }}><ErrorBox text={errorText(error)} /></View>}
      {loading && !data && <Loading />}
      {data && sections.length === 0 && <Empty text="Nothing here yet. New videos will show up soon." />}
      {featured.length > 0 && <Hero items={featured} />}
      <View style={{ height: 20 }} />
      {sections.filter((s) => s.key !== 'latest_watch').map((s) => <Row key={s.key} s={s} cardW={cardW} />)}
    </ScrollView>
  );
}
