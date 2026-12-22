import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { FlatList, Image, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { duration } from '../format';
import { C, MARGIN, R } from '../theme';
import type { Card } from '../types';
import { cardPath } from './Media';
import { Button, T } from './ui';

const SLIDE_MS = 6000;

/** Rounded featured slider: swipe or wait. Same idea as the web hero (images only on mobile to save data). */
export default function Hero({ items }: { items: Card[] }) {
  const { width } = useWindowDimensions();
  const slides = items.slice(0, 5);
  const w = width - MARGIN * 2;
  const h = Math.round(w * 1.15);
  const [idx, setIdx] = useState(0);
  const list = useRef<FlatList<Card>>(null);
  const touching = useRef(false);

  useEffect(() => {
    if (slides.length < 2) return;
    const t = setTimeout(() => { if (!touching.current) { const n = (idx + 1) % slides.length; list.current?.scrollToOffset({ offset: n * (w + 12), animated: true }); setIdx(n); } }, SLIDE_MS);
    return () => clearTimeout(t);
  }, [idx, slides.length, w]);

  if (!slides.length) return null;
  return (
    <View accessibilityLabel="Featured" style={{ marginBottom: 8 }}>
      <FlatList ref={list} data={slides} horizontal showsHorizontalScrollIndicator={false} keyExtractor={(c) => c.id} snapToInterval={w + 12} decelerationRate="fast"
        contentContainerStyle={{ paddingHorizontal: MARGIN, gap: 12 }} onScrollBeginDrag={() => { touching.current = true; }}
        onMomentumScrollEnd={(e) => { touching.current = false; setIdx(Math.round(e.nativeEvent.contentOffset.x / (w + 12))); }}
        renderItem={({ item: c }) => (
          <Pressable accessibilityLabel={c.title} onPress={() => router.push(cardPath(c))} style={{ width: w, height: h, borderRadius: R.xl, overflow: 'hidden', backgroundColor: '#2b2d33' }}>
            {c.thumbnailUrl ? <Image source={{ uri: c.thumbnailUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
            <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,.35)', 'rgba(0,0,0,.85)']} style={StyleSheet.absoluteFill} />
            <View style={{ position: 'absolute', left: 18, right: 18, bottom: 18 }}>
              <T size={28} weight="semi" color="#fff" numberOfLines={2}>{c.title}</T>
              <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', marginTop: 4 }}>
                <T size={13} color="rgba(255,255,255,.85)">{[c.language, duration(c.durationSec)].filter(Boolean).join('  •  ')}</T>
                {c.locked ? <View style={{ backgroundColor: 'rgba(255,255,255,.25)', borderRadius: 4, paddingHorizontal: 6 }}><T size={10} weight="semi" color="#fff">PAID</T></View> : null}
              </View>
              {c.description ? <T size={13} color="rgba(255,255,255,.8)" numberOfLines={2} style={{ marginTop: 8 }}>{c.description}</T> : null}
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
                <Button label={c.locked ? 'Unlock' : 'Play'} icon="play" kind="soft" onPress={() => router.push(`${cardPath(c)}?play=1` as never)} style={{ flex: 1, minHeight: 44 }} />
                <Button label="More info" icon="info" kind="glass" onPress={() => router.push(cardPath(c))} style={{ flex: 1, minHeight: 44 }} />
              </View>
            </View>
          </Pressable>
        )} />
      {slides.length > 1 && (
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 12 }}>
          {slides.map((s, i) => <View key={s.id} style={{ width: i === idx ? 18 : 6, height: 6, borderRadius: 3, backgroundColor: i === idx ? C.ink : C.line }} />)}
        </View>
      )}
    </View>
  );
}
