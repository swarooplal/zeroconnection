import { ScrollView } from 'react-native';
import { MARGIN } from '../theme';

/** Horizontal row of cards. A plain ScrollView is the most reliable inside a vertical page on Android and iPhone. */
export function HRow({ children, gap = 12 }: { children: React.ReactNode; gap?: number }) {
  return (
    <ScrollView horizontal nestedScrollEnabled directionalLockEnabled showsHorizontalScrollIndicator={false} decelerationRate="normal" scrollEventThrottle={32}
      contentContainerStyle={{ paddingHorizontal: MARGIN, gap, alignItems: 'flex-start' }}>
      {children}
    </ScrollView>
  );
}
