import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { C, F, R } from '../theme';
import { Icon } from './Icon';

export function T({ children, style, size = 15, weight = 'regular', color = C.ink, numberOfLines }: { children: React.ReactNode; style?: StyleProp<TextStyle>; size?: number; weight?: keyof typeof F; color?: string; numberOfLines?: number }) {
  return <Text numberOfLines={numberOfLines} style={[{ fontFamily: F[weight], fontSize: size, color, lineHeight: Math.round(size * 1.4) }, style]}>{children}</Text>;
}

export function Button({ label, onPress, kind = 'primary', busy, disabled, icon, style, testID }: { label: string; onPress?: () => void; kind?: 'primary' | 'secondary' | 'soft' | 'glass'; busy?: boolean; disabled?: boolean; icon?: string; style?: StyleProp<ViewStyle>; testID?: string }) {
  const dark = kind === 'primary';
  const fg = dark || kind === 'glass' ? '#fff' : C.ink;
  const bg = kind === 'primary' ? C.ink : kind === 'soft' ? C.surface : kind === 'glass' ? 'rgba(255,255,255,.2)' : 'transparent';
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} disabled={disabled || busy} onPress={onPress}
      style={({ pressed }) => [s.btn, { backgroundColor: bg, borderColor: kind === 'secondary' ? C.ink : 'transparent', opacity: disabled ? 0.45 : pressed ? 0.8 : 1 }, style]}>
      {busy ? <ActivityIndicator color={fg} /> : <>{icon ? <Icon name={icon} size={18} color={fg} /> : null}<T weight="medium" color={fg}>{label}</T></>}
    </Pressable>
  );
}

export const ErrorBox = ({ text }: { text?: string | null }) => (text ? <View accessibilityRole="alert" style={s.err}><T color={C.danger} size={14}>{text}</T></View> : null);
export const InfoBox = ({ text }: { text?: string | null }) => (text ? <View style={s.info}><T size={14}>{text}</T></View> : null);
export const Empty = ({ text }: { text: string }) => <View style={{ padding: 40, alignItems: 'center' }}><T color={C.ink2} style={{ textAlign: 'center' }}>{text}</T></View>;
export const Loading = () => <View style={{ padding: 40, alignItems: 'center' }}><ActivityIndicator color={C.ink} /></View>;

export function Segmented<K extends string>({ value, options, onChange }: { value: K; options: { key: K; label: string; icon?: string }[]; onChange: (k: K) => void }) {
  return (
    <View style={s.seg} accessibilityRole="tablist">
      {options.map((o) => (
        <Pressable key={o.key} accessibilityRole="button" accessibilityState={{ selected: value === o.key }} accessibilityLabel={o.label} onPress={() => onChange(o.key)} style={[s.segBtn, value === o.key && { backgroundColor: C.ink }]}>
          {o.icon ? <Icon name={o.icon} size={16} color={value === o.key ? '#fff' : C.ink2} /> : null}
          <T size={14} weight="medium" color={value === o.key ? '#fff' : C.ink2}>{o.label}</T>
        </Pressable>
      ))}
    </View>
  );
}

export function Tabs<K extends string>({ value, options, onChange }: { value: K; options: { key: K; label: string }[]; onChange: (k: K) => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8, marginBottom: 16 }}>
      {options.map((o) => (
        <Pressable key={o.key} accessibilityRole="tab" accessibilityState={{ selected: value === o.key }} onPress={() => onChange(o.key)} style={[s.tab, value === o.key && { backgroundColor: C.ink, borderColor: C.ink }]}>
          <T size={14} weight="medium" color={value === o.key ? '#fff' : C.ink}>{o.label}</T>
        </Pressable>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  btn: { minHeight: 48, borderRadius: R.md, borderWidth: 1, paddingHorizontal: 20, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
  err: { backgroundColor: C.dangerBg, borderRadius: R.md, padding: 12, marginBottom: 12 },
  info: { backgroundColor: C.info, borderRadius: R.md, padding: 12, marginBottom: 12 },
  seg: { flexDirection: 'row', backgroundColor: C.surface, borderRadius: R.pill, padding: 3 },
  segBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, minHeight: 34, borderRadius: R.pill },
  tab: { paddingHorizontal: 16, minHeight: 36, borderRadius: R.pill, borderWidth: 1, borderColor: C.line, justifyContent: 'center' },
});
