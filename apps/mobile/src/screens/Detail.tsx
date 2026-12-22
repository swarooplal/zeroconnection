import { useEvent } from 'expo';
import { Link, router, useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import { Image } from 'expo-image';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError, api, errorText } from '../api';
import { Heart } from '../components/Heart';
import { Icon } from '../components/Icon';
import { MediaCard } from '../components/Media';
import { UnlockSheet } from '../components/Unlock';
import { Button, ErrorBox, Loading, T } from '../components/ui';
import { duration } from '../format';
import { cardFor, useSWR } from '../cache';
import { C, MARGIN, R } from '../theme';
import type { Card, Section, VideoDetail } from '../types';

function Player({ src, resumeAt, onProgress }: { src: string; resumeAt: number; onProgress: (pos: number, dur: number, force?: boolean) => void }) {
  const player = useVideoPlayer(src, (p) => { p.timeUpdateEventInterval = 5; if (resumeAt > 5) p.currentTime = resumeAt; p.play(); });
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  const prev = useRef(isPlaying);
  useEffect(() => { if (prev.current && !isPlaying) onProgress(player.currentTime, player.duration, true); prev.current = isPlaying; }, [isPlaying, onProgress, player]);
  useEffect(() => { const t = setInterval(() => onProgress(player.currentTime, player.duration), 10000); return () => clearInterval(t); }, [onProgress, player]);
  return <VideoView player={player} style={StyleSheet.absoluteFill} nativeControls allowsFullscreen contentFit="contain" />;
}

export default function Detail({ kind }: { kind: 'video' | 'bts' }) {
  const { id = '', play: autoPlay } = useLocalSearchParams<{ id: string; play?: string }>();
  const inset = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const base = kind === 'bts' ? '/v1/bts' : '/v1/videos';
  // Paint at once from the card the user just tapped; the full details fill in a moment later.
  const swr = useSWR<VideoDetail>(`${base}/${id}`, 15_000);
  const seed = cardFor(kind, id);
  const ready = !!swr.data;
  const v: VideoDetail | null = swr.data ?? (seed ? { ...seed, description: seed.description ?? '', category: '', views: 0, likes: 0, liked: !!seed.liked, inMyList: !!seed.inMyList, progressSec: 0, access: { allowed: !seed.locked } } : null);
  const setData = (d: VideoDetail) => swr.setData(d);
  const error = swr.error; const loading = swr.loading;
  const more = useSWR<{ sections: Section[] }>(kind === 'bts' ? '/v1/bts/home' : '/v1/home', 5 * 60_000);
  const [src, setSrc] = useState<string | null>(null);
  const [playErr, setPlayErr] = useState('');
  const [sheet, setSheet] = useState(false);
  const [busy, setBusy] = useState(false);
  const lastSaved = useRef(0);

  useEffect(() => { setSrc(null); setPlayErr(''); setSheet(false); lastSaved.current = 0; }, [id]);

  async function play() {
    if (!v || !ready) return;
    if (v.locked) { setSheet(true); return; }
    setBusy(true); setPlayErr('');
    try { setSrc((await api<{ url: string }>('POST', `${base}/${id}/playback`)).url); }
    catch (e) { if (e instanceof ApiError && e.code === 'payment_required') setSheet(true); else setPlayErr(errorText(e)); }
    finally { setBusy(false); }
  }
  useEffect(() => { if (ready && autoPlay && !src) void play(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [ready]);

  const save = useRef((pos: number, dur: number, force = false) => {
    if (!isFinite(dur) || dur <= 0) return;
    const p = Math.floor(pos);
    if (!force && Math.abs(p - lastSaved.current) < 10) return;
    lastSaved.current = p;
    void api('PUT', `/v1/${kind}/${id}/progress`, { positionSec: Math.min(p, Math.floor(dur)), durationSec: Math.floor(dur) }).catch(() => {});
  }).current;

  async function toggle(what: 'like' | 'my-list') {
    if (!v || !ready) return;
    const on = what === 'like' ? !v.liked : !v.inMyList;
    setData({ ...v, ...(what === 'like' ? { liked: on, likes: v.likes + (on ? 1 : -1) } : { inMyList: on }) });
    try { await api(on ? 'PUT' : 'DELETE', `/v1/${kind}/${id}/${what}`); } catch { setData(v); }
  }

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  if (loading && !v) return <Loading />;
  if (!v && !error) return <Loading />;
  if (!v) return <View style={{ padding: MARGIN, paddingTop: inset.top + 20 }}><ErrorBox text={errorText(error)} /><Button kind="soft" label="Back" onPress={back} /></View>;
  const suggestions: Card[] = [...new Map((more.data?.sections ?? []).flatMap((s) => s.items).filter((i) => i.id !== v.id).map((i) => [i.id, i])).values()].slice(0, 8);
  const ph = Math.round(width * 9 / 16);
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ paddingBottom: inset.bottom + 32 }}>
      <View style={{ width, height: ph + inset.top, paddingTop: inset.top, backgroundColor: '#000' }}>
        <View style={{ flex: 1 }}>
          {src ? <Player src={src} resumeAt={v.progressSec} onProgress={save} /> : (
            <Pressable accessibilityLabel={v.locked ? 'Subscribe to watch' : 'Play'} onPress={play} disabled={busy} style={StyleSheet.absoluteFill}>
              {v.thumbnailUrl ? <Image source={{ uri: v.thumbnailUrl, cacheKey: `t:${v.id}` }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" /> : null}
              <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,.25)', alignItems: 'center', justifyContent: 'center' }]}>
                <View style={s.playbtn}><Icon name={v.locked ? 'lock' : 'play'} size={28} color={C.ink} /></View>
                {v.locked ? <T size={13} color="#fff" style={{ marginTop: 10 }}>Subscribe to watch</T> : null}
              </View>
            </Pressable>
          )}
        </View>
        <Pressable accessibilityLabel="Back" onPress={back} style={[s.back, { top: inset.top + 8 }]} hitSlop={8}><Icon name="arrow-left" size={20} color="#fff" /></Pressable>
      </View>
      <View style={{ padding: MARGIN }}>
        <ErrorBox text={playErr} />
        <T size={26} weight="semi">{v.title}</T>
        <T size={13} color={C.ink2} style={{ marginTop: 4 }}>{[v.language, duration(v.durationSec), v.category].filter(Boolean).join(' · ')}</T>
        <View style={{ flexDirection: 'row', gap: 10, marginVertical: 16 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={v.liked ? 'Liked' : 'Like'} accessibilityState={{ selected: !!v.liked }} onPress={() => toggle('like')} style={s.action}>
            <Heart on={!!v.liked} size={20} /><T weight="medium">{v.liked ? 'Liked' : 'Like'}</T>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={v.inMyList ? 'In My List' : 'Add to My List'} onPress={() => toggle('my-list')} style={s.action}>
            <Icon name={v.inMyList ? 'check' : 'plus'} size={20} /><T weight="medium">{v.inMyList ? 'In My List' : 'My List'}</T>
          </Pressable>
        </View>
        {v.description ? <T color={C.ink2}>{v.description}</T> : null}
      </View>
      {suggestions.length > 0 && (
        <View style={{ paddingLeft: MARGIN, marginTop: 8 }}>
          <T size={20} weight="semi" style={{ marginBottom: 12 }}>More like this</T>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingRight: MARGIN }}>
            {suggestions.map((i) => <MediaCard key={i.id} item={i} width={200} />)}
          </ScrollView>
        </View>
      )}
      {sheet && <UnlockSheet type={kind} id={v.id} name={v.title} pricePaise={v.pricePaise} onClose={() => setSheet(false)} />}
    </ScrollView>
  );
}
const s = StyleSheet.create({
  playbtn: { width: 64, height: 64, borderRadius: 32, backgroundColor: 'rgba(255,255,255,.92)', alignItems: 'center', justifyContent: 'center' },
  back: { position: 'absolute', left: 12, width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(23,26,32,.6)', alignItems: 'center', justifyContent: 'center' },
  action: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.surface, borderRadius: R.md, paddingHorizontal: 16, minHeight: 44 },
});
