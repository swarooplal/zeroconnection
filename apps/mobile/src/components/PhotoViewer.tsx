import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, errorText } from '../api';
import { ago, compact, rupees } from '../format';
import { C, F, R } from '../theme';
import type { Photo } from '../types';
import { Heart } from './Heart';
import { Icon } from './Icon';
import { Sheet } from './Sheet';
import { Button, ErrorBox, T } from './ui';

interface Comment { id: string; body: string; createdAt: string; userName: string }

function CommentsSheet({ photo, onClose, onCount }: { photo: Photo; onClose: () => void; onCount: (n: number) => void }) {
  const [items, setItems] = useState<Comment[] | null>(null);
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => { void api<{ items: Comment[] }>('GET', `/v1/photos/${photo.id}/comments`).then((r) => setItems(r.items)).catch((e) => setErr(errorText(e))); }, [photo.id]);
  async function send() {
    if (!text.trim()) return;
    setErr('');
    try {
      await api('POST', `/v1/photos/${photo.id}/comments`, { body: text.trim() });
      const r = await api<{ items: Comment[] }>('GET', `/v1/photos/${photo.id}/comments`);
      setItems(r.items); onCount(r.items.length); setText('');
    } catch (x) { setErr(errorText(x)); }
  }
  return (
    <Sheet title="Comments" onClose={onClose}>
      <ErrorBox text={err} />
      <View style={{ maxHeight: 280, marginBottom: 10 }}>
        {items === null ? <T color={C.ink2}>Loading…</T> : items.length === 0 ? <T color={C.ink2}>No comments yet.</T> : (
          <FlatList data={items} keyExtractor={(c) => c.id} renderItem={({ item: c }) => <T style={{ marginBottom: 8 }}><T weight="semi">{c.userName} </T><T color={C.ink2}>{c.body}</T></T>} />
        )}
      </View>
      {photo.commentsEnabled && !photo.locked && (
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flexDirection: 'row', gap: 8 }}>
          <TextInput accessibilityLabel="Add a comment" placeholder="Add a comment" placeholderTextColor={C.ink3} value={text} onChangeText={setText} maxLength={1000} style={{ flex: 1, borderWidth: 1, borderColor: C.line, borderRadius: R.md, paddingHorizontal: 12, minHeight: 44, fontFamily: F.regular, fontSize: 15 }} />
          <Button label="Post" onPress={send} disabled={!text.trim()} style={{ minHeight: 44 }} />
        </KeyboardAvoidingView>
      )}
    </Sheet>
  );
}

export function PhotoViewer({ list, index, onIndex, onClose, onLike, onUnlock, onShare, onCount }: {
  list: Photo[]; index: number; onIndex: (i: number) => void; onClose: () => void;
  onLike: (p: Photo) => void; onUnlock: (p: Photo) => void; onShare: (p: Photo) => void; onCount: (id: string, n: number) => void;
}) {
  const { width, height } = useWindowDimensions();
  const inset = useSafeAreaInsets();
  const ref = useRef<FlatList<Photo>>(null);
  const [comments, setComments] = useState(false);
  const p = list[index];
  if (!p) return null;
  return (
    <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: '#0b0c0f' }} accessibilityViewIsModal>
        <FlatList ref={ref} data={list} horizontal pagingEnabled showsHorizontalScrollIndicator={false} keyExtractor={(x) => x.id} initialScrollIndex={index}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          onMomentumScrollEnd={(e) => onIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
          renderItem={({ item }) => (
            <View style={{ width, height, alignItems: 'center', justifyContent: 'center' }}>
              {item.imageUrl ? <Image source={{ uri: item.imageUrl, cacheKey: `p:${item.id}:f` }} style={{ width, height: height * 0.72 }} contentFit="contain" accessibilityLabel={item.caption} cachePolicy="memory-disk" /> : (
                <View style={{ width, height: height * 0.72, alignItems: 'center', justifyContent: 'center' }}>
                  {item.previewUrl ? <Image source={{ uri: item.previewUrl, cacheKey: `p:${item.id}:l` }} blurRadius={20} style={[StyleSheet.absoluteFill, { opacity: 0.8 }]} contentFit="cover" /> : null}
                  <View style={{ alignItems: 'center', gap: 10 }}>
                    <Icon name="lock" size={30} color="#fff" /><T color="#fff">Paid photo</T>
                    <Button kind="soft" label={`Unlock${item.pricePaise ? ` · ${rupees(item.pricePaise)}` : ''}`} onPress={() => onUnlock(item)} />
                  </View>
                </View>
              )}
            </View>
          )} />
        <Pressable accessibilityLabel="Close" onPress={onClose} style={[s.close, { top: inset.top + 10 }]} hitSlop={8}><Icon name="x" size={22} color="#fff" /></Pressable>
        <View style={[s.bottom, { paddingBottom: inset.bottom + 14 }]} pointerEvents="box-none">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={s.avatar}><T weight="semi" color="#fff">{(p.postedAs || 'Z').charAt(0).toUpperCase()}</T></View>
            <View><T weight="semi" color="#fff">{p.postedAs || 'ZeroConnection'}</T><T size={12} color="rgba(255,255,255,.7)">{ago(p.createdAt)}</T></View>
            <T size={12} color="rgba(255,255,255,.6)" style={{ marginLeft: 'auto' }}>{index + 1} / {list.length}</T>
          </View>
          {p.caption ? <T color="#fff" style={{ marginTop: 8 }}>{p.caption}</T> : null}
          <View style={{ flexDirection: 'row', gap: 26, marginTop: 12, alignItems: 'center' }}>
            <Pressable accessibilityRole="button" accessibilityLabel={p.liked ? 'Unlike' : 'Like'} onPress={() => onLike(p)} style={s.act}><Heart on={p.liked} size={24} color="#fff" /><T color="#fff">{compact(p.likes)}</T></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Comments" onPress={() => setComments(true)} style={s.act}><Icon name="comment" size={24} color="#fff" /><T color="#fff">{compact(p.comments)}</T></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Share" onPress={() => onShare(p)} style={s.act}><Icon name="share" size={24} color="#fff" /></Pressable>
          </View>
        </View>
        {comments && <CommentsSheet photo={p} onClose={() => setComments(false)} onCount={(n) => onCount(p.id, n)} />}
      </View>
    </Modal>
  );
}
const s = StyleSheet.create({
  close: { position: 'absolute', right: 14, width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(23,26,32,.9)', borderWidth: 1, borderColor: 'rgba(255,255,255,.75)', alignItems: 'center', justifyContent: 'center' },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: 16, backgroundColor: 'rgba(0,0,0,.55)' },
  avatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,.2)', alignItems: 'center', justifyContent: 'center' },
  act: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 36 },
});
