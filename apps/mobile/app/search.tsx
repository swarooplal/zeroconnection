import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, errorText } from '../src/api';
import { Icon } from '../src/components/Icon';
import { MediaCard } from '../src/components/Media';
import { Empty, ErrorBox } from '../src/components/ui';
import { useLoad } from '../src/hooks';
import { C, F, MARGIN, R } from '../src/theme';
import type { Card, Section } from '../src/types';

/** Searches what is already on the home rows, so it needs no extra server call (same as the web app). */
export default function Search() {
  const inset = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { data, error } = useLoad(() => api<{ sections: Section[] }>('GET', '/v1/home'), []);
  const [q, setQ] = useState('');
  const all = new Map<string, Card>();
  data?.sections.forEach((s) => s.items.forEach((i) => all.set(i.id, i)));
  const needle = q.trim().toLowerCase();
  const hits = needle ? [...all.values()].filter((i) => i.title.toLowerCase().includes(needle) || (i.language ?? '').toLowerCase().includes(needle)) : [];
  const w = Math.floor((width - MARGIN * 2 - 12) / 2);
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: inset.top + 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: MARGIN, marginBottom: 12 }}>
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.surface, borderRadius: R.pill, paddingHorizontal: 14, minHeight: 44 }}>
          <Icon name="search" size={18} color={C.ink2} />
          <TextInput testID="search-input" accessibilityLabel="Search" autoFocus value={q} onChangeText={setQ} placeholder="Search titles or language" placeholderTextColor={C.ink3} style={{ flex: 1, fontFamily: F.regular, fontSize: 16, color: C.ink }} />
        </View>
        <Pressable accessibilityLabel="Cancel search" onPress={() => router.back()} hitSlop={8}><Icon name="x" size={22} /></Pressable>
      </View>
      {error && <View style={{ paddingHorizontal: MARGIN }}><ErrorBox text={errorText(error)} /></View>}
      {!needle && <Empty text="Type a title or a language." />}
      {needle && hits.length === 0 && <Empty text={`No videos match “${q}”.`} />}
      <FlatList data={hits} numColumns={2} keyExtractor={(i) => i.id} contentContainerStyle={{ paddingHorizontal: MARGIN, paddingBottom: 24 }} columnWrapperStyle={{ gap: 12, marginBottom: 16 }}
        renderItem={({ item }) => <MediaCard item={item} width={w} />} />
    </View>
  );
}
