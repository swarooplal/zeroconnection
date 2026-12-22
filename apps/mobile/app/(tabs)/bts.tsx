import { useEffect, useState } from 'react';
import { FlatList, ScrollView, View, useWindowDimensions } from 'react-native';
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
  const [sections, setSections] = useState<Section[] | null>(null);
  const [tab, setTab] = useState<Tab>('latest');
  const [grid, setGrid] = useState<Card[] | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { api<{ sections: Section[] }>('GET', '/v1/bts/home').then((r) => setSections(r.sections)).catch((e) => setErr(errorText(e))); }, []);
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
        <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
          {sections === null && !err && <Loading />}
          {empty && <Empty text="Nothing here yet." />}
          {sections?.map((s) => (
            <View key={s.key} accessibilityLabel={s.title} style={{ marginBottom: 28 }}>
              <T size={20} weight="semi" style={{ paddingHorizontal: MARGIN, marginBottom: 12 }}>{s.title}</T>
              <FlatList horizontal data={s.items} keyExtractor={(c) => c.id} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: MARGIN, gap: s.key === 'top10' ? 6 : 12 }}
                renderItem={({ item: c, index: i }) => s.key === 'top10' ? (
                  <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
                    <RankNumber n={c.rank ?? i + 1} height={Math.round(cw * 0.5625)} />
                    <MediaCard item={c} width={cw} />
                  </View>
                ) : <MediaCard item={c} width={cw} />} />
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
