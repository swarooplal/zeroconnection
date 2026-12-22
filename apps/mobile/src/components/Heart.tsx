import { useEffect, useRef } from 'react';
import { Animated, Easing, View } from 'react-native';
import { C } from '../theme';
import { Icon } from './Icon';

/** Heart that pops, with a ring and sparks, when it turns from not-liked to liked (not on first render). Same feel as the web app. */
export function Heart({ on, size = 22, color = C.ink }: { on: boolean; size?: number; color?: string }) {
  const before = useRef(on);
  const pop = useRef(new Animated.Value(1)).current;
  const burst = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (on && !before.current) {
      pop.setValue(0.6); burst.setValue(0);
      Animated.parallel([
        Animated.spring(pop, { toValue: 1, friction: 3, tension: 160, useNativeDriver: true }),
        Animated.timing(burst, { toValue: 1, duration: 550, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      ]).start();
    }
    before.current = on;
  }, [on, pop, burst]);
  const ring = { opacity: burst.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 0.7, 0] }), transform: [{ scale: burst.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1.7] }) }] };
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} pointerEvents="none">
      <Animated.View style={[{ position: 'absolute', width: size + 10, height: size + 10, borderRadius: 99, borderWidth: 2, borderColor: color }, ring]} />
      {[0, 60, 120, 180, 240, 300].map((a) => (
        <Animated.View key={a} style={{ position: 'absolute', width: 4, height: 4, borderRadius: 2, backgroundColor: color,
          opacity: burst.interpolate({ inputRange: [0, 0.1, 1], outputRange: [0, 1, 0] }),
          transform: [{ rotate: `${a}deg` }, { translateY: burst.interpolate({ inputRange: [0, 1], outputRange: [-6, -(size * 0.95)] }) }, { scale: burst.interpolate({ inputRange: [0, 1], outputRange: [1, 0.2] }) }] }} />
      ))}
      <Animated.View style={{ transform: [{ scale: pop }] }}><Icon name="heart" size={size} color={color} filled={on} /></Animated.View>
    </View>
  );
}
