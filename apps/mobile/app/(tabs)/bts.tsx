import { useEffect, useState } from 'react';
import { FlatList, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSWR } from '../../src/cache';
import { HRow } from '../../src/components/HRow';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, errorText } from '../../src/api';
import { MediaCard } from '../../src/components/Media';
import { RankNumber } from '../../src/components/RankNumber';
import { Empty, ErrorBox, Loading, Segmented, Tabs, T } from '../../src/components/ui';
import { MARGIN } from '../../src/theme';
import type { Card, Section } from '../../src/types';

type Tab = 'latest' | 'trending' | 'hot';

export default function Bts() {
  const inset = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [view, setView] = useState<'rows' | 'grid'>('rows');
  const swr = useSWR<{ sections: Section[] }>('/v1/bts/home');
  const sections = swr.data?.sections ?? null;
  const [tab, setTab] = useState<Tab>('latest');
  const [grid, setGrid] = useState<Card[] | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    if (view !== 'grid') return;
    setGrid(null); setErr('');
    api<{ items: Card[] }>('GET', `/v1/bts?tab=${tab}`).then((r) => setGrid(r.items)).catch((e) => setErr(errorText(e)));
  }, [view, tab]);
  const cw = Math.min(260, Math.round(width * 0.62));
  const gw = Math.floor((width - MARGIN * 2 - 12) / 2);
  const empty = sections !== null && sections.length === 0;
  return (
    <View style={{ flex: 1, paddingTop: inset.top + 8 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: MARGIN, marginBottom: 16 }}>
        <T size={24} weight="semi">Behind the scenes</T>
        <Segmented value={view} onChange={setView} options={[{ key: 'rows', label: 'Browse', icon: 'list' }, { key: 'grid', label: 'Grid', icon: 'grid' }]} />
      </View>
      {err ? <View style={{ paddingHorizontal: MARGIN }}><ErrorBox text={err} /></View> : null}
      {view === 'rows' ? (
        <ScrollView nestedScrollEnabled contentContainerStyle={{ paddingBottom: 24 }}>
          {sections === null && !err && !swr.error && <Loading />}
          {swr.error && sections === null && <View style={{ paddingHorizontal: MARGIN }}><ErrorBox text={errorText(swr.error)} /></View>}
          {empty && <Empty text="Nothing here yet." />}
          {sections?.map((s) => (
            <View key={s.key} accessibilityLabel={s.title} style={{ marginBottom: 28 }}>
              <T size={20} weight="semi" style={{ paddingHorizontal: MARGIN, marginBottom: 12 }}>{s.title}</T>
              <HRow gap={s.key === 'top10' ? 6 : 12}>
                {s.items.map((c, i) => s.key === 'top10' ? (
                  <View key={c.id} style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
                    <RankNumber n={c.rank ?? i + 1} height={Math.round(cw * 0.5625)} />
                    <MediaCard item={c} width={cw} />
                  </View>
                ) : <MediaCard key={c.id} item={c} width={cw} />)}
              </HRow>
            </View>
          ))}
        </ScrollView>
      ) : (
        <FlatList data={grid ?? []} numColumns={2} keyExtractor={(c) => c.id} contentContainerStyle={{ paddingHorizontal: MARGIN, paddingBottom: 24 }} columnWrapperStyle={{ gap: 12, marginBottom: 16 }}
          ListHeaderComponent={<Tabs value={tab} onChange={setTab} options={[{ key: 'latest', label: 'Latest' }, { key: 'trending', label: 'Trending' }, { key: 'hot', label: 'Hot' }]} />}
          ListEmptyComponent={grid === null && !err ? <Loading /> : <Empty text="Nothing here yet." />}
          renderItem={({ item }) => <MediaCard item={item} width={gw} />} />
      )}
    </View>
  );
}
