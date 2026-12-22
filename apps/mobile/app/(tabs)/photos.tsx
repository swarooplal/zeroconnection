import { Image } from 'expo-image';
import { memo, useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, ScrollView, Share, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, errorText } from '../../src/api';
import { useSWR } from '../../src/cache';
import { HRow } from '../../src/components/HRow';
import { Icon } from '../../src/components/Icon';
import { PhotoViewer } from '../../src/components/PhotoViewer';
import { RankNumber } from '../../src/components/RankNumber';
import { UnlockSheet } from '../../src/components/Unlock';
import { Button, Empty, ErrorBox, Loading, Segmented, Tabs, T } from '../../src/components/ui';
import { rupees } from '../../src/format';
import { C, MARGIN, R } from '../../src/theme';
import type { Photo } from '../../src/types';

type Tab = 'latest' | 'trending' | 'hot';
interface PSection { key: string; title: string; items: Photo[] }
type Ctx = { list: Photo[]; index: number } | null;

const Tile = memo(function Tile({ p, w, h, onOpen }: { p: Photo; w: number; h: number; onOpen: () => void }) {
  const src = p.imageUrl ?? p.previewUrl ?? null;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={p.locked ? `${p.caption || 'Photo'} (locked)` : p.caption || 'Photo'} onPress={onOpen} style={{ width: w, height: h, borderRadius: R.lg, overflow: 'hidden', backgroundColor: '#2b2d33' }}>
      {src ? <Image source={{ uri: src, cacheKey: `p:${p.id}:${p.locked ? 'l' : 'f'}` }} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={p.locked ? 14 : 0} transition={120} recyclingKey={p.id} cachePolicy="memory-disk" /> : null}
      {p.locked ? (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(23,26,32,.28)', alignItems: 'center', justifyContent: 'center' }]}>
          <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', backgroundColor: 'rgba(23,26,32,.88)', borderRadius: 99, paddingHorizontal: 12, paddingVertical: 6 }}>
            <Icon name="lock" size={14} color="#fff" /><T size={12} weight="medium" color="#fff">{p.pricePaise ? rupees(p.pricePaise) : 'Locked'}</T>
          </View>
        </View>
      ) : null}
    </Pressable>
  );
});

export default function Photos() {
  const inset = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [view, setView] = useState<'rows' | 'grid'>('rows');
  const swr = useSWR<{ sections: PSection[] }>('/v1/photos/home');
  const sections = swr.data?.sections ?? null;
  const setSections = (fn: (cur: PSection[] | null) => PSection[] | null) => swr.setData((cur) => (cur ? { sections: fn(cur.sections) ?? cur.sections } : cur));
  const [tab, setTab] = useState<Tab>('latest');
  const [grid, setGrid] = useState<Photo[]>([]);
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [gridLoading, setGridLoading] = useState(false);
  const [err, setErr] = useState('');
  const [ctx, setCtx] = useState<Ctx>(null);
  const [unlock, setUnlock] = useState<Photo | null>(null);

  const loadGrid = useCallback(async (t: Tab, p: number) => {
    setGridLoading(true); setErr('');
    try {
      const r = await api<{ items: Photo[] }>('GET', `/v1/photos?tab=${t}&page=${p}`);
      setGrid((cur) => (p === 1 ? r.items : [...cur, ...r.items])); setMore(r.items.length >= 20); setPage(p);
    } catch (e) { setErr(errorText(e)); } finally { setGridLoading(false); }
  }, []);
  useEffect(() => { if (view === 'grid') void loadGrid(tab, 1); }, [view, tab, loadGrid]);

  // One change (like, comment count) is applied to every list that shows that photo.
  const patch = (id: string, p: Partial<Photo>) => {
    setSections((cur) => cur && cur.map((s) => ({ ...s, items: s.items.map((x) => (x.id === id ? { ...x, ...p } : x)) })));
    setGrid((cur) => cur.map((x) => (x.id === id ? { ...x, ...p } : x)));
    setCtx((c) => c && { ...c, list: c.list.map((x) => (x.id === id ? { ...x, ...p } : x)) });
  };
  async function like(p: Photo) {
    const on = !p.liked;
    patch(p.id, { liked: on, likes: p.likes + (on ? 1 : -1) });
    try { await api(on ? 'PUT' : 'DELETE', `/v1/photo/${p.id}/like`); } catch { patch(p.id, { liked: p.liked, likes: p.likes }); }
  }
  const share = (p: Photo) => { void Share.share({ message: `${p.caption || 'A photo'} — ZeroConnection` }).catch(() => {}); };
  const openFrom = (list: Photo[]) => (i: number) => setCtx({ list, index: i });
  const tw = Math.round(width * 0.38), th = Math.round(tw * 4 / 3);
  const gw = Math.floor((width - MARGIN * 2 - 10) / 2);
  const empty = sections !== null && sections.length === 0;

  return (
    <View style={{ flex: 1, paddingTop: inset.top + 8 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: MARGIN, marginBottom: 16 }}>
        <T size={30} weight="semi">Photos</T>
        <Segmented value={view} onChange={setView} options={[{ key: 'rows', label: 'Browse', icon: 'list' }, { key: 'grid', label: 'Grid', icon: 'grid' }]} />
      </View>
      {err ? <View style={{ paddingHorizontal: MARGIN }}><ErrorBox text={err} /></View> : null}
      {view === 'rows' ? (
        <ScrollView nestedScrollEnabled contentContainerStyle={{ paddingBottom: 24 }}>
          {sections === null && !err && !swr.error && <Loading />}
          {swr.error && sections === null && <View style={{ paddingHorizontal: MARGIN }}><ErrorBox text={errorText(swr.error)} /></View>}
          {empty && <Empty text="No photos here yet." />}
          {sections?.map((s) => (
            <View key={s.key} accessibilityLabel={s.title} style={{ marginBottom: 28 }}>
              <T size={20} weight="semi" style={{ paddingHorizontal: MARGIN, marginBottom: 12 }}>{s.title}</T>
              <HRow gap={s.key === 'top10' ? 4 : 10}>
                {s.items.map((p, i) => s.key === 'top10' ? (
                  <View key={p.id} style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
                    <RankNumber n={p.rank ?? i + 1} height={th * 0.8} />
                    <View style={{ marginLeft: -tw * 0.12 }}><Tile p={p} w={tw} h={th} onOpen={() => openFrom(s.items)(i)} /></View>
                  </View>
                ) : <Tile key={p.id} p={p} w={tw} h={th} onOpen={() => openFrom(s.items)(i)} />)}
              </HRow>
            </View>
          ))}
        </ScrollView>
      ) : (
        <FlatList data={grid} numColumns={2} keyExtractor={(p) => p.id} contentContainerStyle={{ paddingHorizontal: MARGIN, paddingBottom: 24 }} columnWrapperStyle={{ gap: 10, marginBottom: 10 }}
          ListHeaderComponent={<Tabs value={tab} onChange={setTab} options={[{ key: 'latest', label: 'Latest' }, { key: 'trending', label: 'Trending' }, { key: 'hot', label: 'Hot' }]} />}
          ListEmptyComponent={gridLoading ? <Loading /> : <Empty text="No photos here yet." />}
          ListFooterComponent={more && !gridLoading ? <Button kind="secondary" label="Load more" onPress={() => loadGrid(tab, page + 1)} /> : null}
          renderItem={({ item: p, index: i }) => <Tile p={p} w={gw} h={gw} onOpen={() => openFrom(grid)(i)} />} />
      )}
      {ctx && <PhotoViewer list={ctx.list} index={ctx.index} onIndex={(i) => setCtx({ ...ctx, index: i })} onClose={() => setCtx(null)} onLike={like} onUnlock={(p) => { setCtx(null); setUnlock(p); }} onShare={share} onCount={(id, n) => patch(id, { comments: n })} />}
      {unlock && <UnlockSheet type="photo" id={unlock.id} name="this photo" pricePaise={unlock.pricePaise} onClose={() => setUnlock(null)} />}
    </View>
  );
}
