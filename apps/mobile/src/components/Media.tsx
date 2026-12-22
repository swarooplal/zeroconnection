import { Image } from 'expo-image';
import { router } from 'expo-router';
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { duration, timeLeft } from '../format';
import { C, R } from '../theme';
import type { Card } from '../types';
import { T } from './ui';

export const cardPath = (c: Pick<Card, 'id' | 'type'>) => `/${c.type === 'bts' ? 'bts' : 'video'}/${c.id}` as const;

function MediaCardBase({ item, width, big }: { item: Card; width: number; big?: boolean }) {
  const meta = item.progressSec !== undefined ? timeLeft(item.durationSec, item.progressSec) : [item.language, duration(item.durationSec)].filter(Boolean).join(' · ');
  const h = Math.round(width * (big ? 0.62 : 9 / 16));
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={item.title} onPress={() => router.push(cardPath(item))} style={{ width }}>
      <View style={{ width, height: h, borderRadius: R.lg, overflow: 'hidden', backgroundColor: '#2b2d33' }}>
        {item.thumbnailUrl ? <Image source={{ uri: item.thumbnailUrl, cacheKey: `t:${item.id}` }} style={StyleSheet.absoluteFill} contentFit="cover" transition={120} recyclingKey={item.id} cachePolicy="memory-disk" /> : null}
        {item.locked ? <View style={s.badge}><T size={10} weight="semi" color="#fff">PAID</T></View> : null}
        {item.progressSec !== undefined && item.durationSec > 0 ? <View style={s.bar}><View style={{ height: 3, width: `${Math.min(100, (item.progressSec / item.durationSec) * 100)}%`, backgroundColor: '#fff' }} /></View> : null}
      </View>
      <T size={14} weight="medium" numberOfLines={1} style={{ marginTop: 8 }}>{item.title}</T>
      {meta ? <T size={12} color={C.ink2} numberOfLines={1}>{meta}</T> : null}
    </Pressable>
  );
}

export const MediaCard = memo(MediaCardBase);

const s = StyleSheet.create({
  badge: { position: 'absolute', top: 8, left: 8, backgroundColor: 'rgba(23,26,32,.9)', borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 },
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 3, backgroundColor: 'rgba(255,255,255,.3)' },
});
