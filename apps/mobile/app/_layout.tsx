import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, useFonts } from '@expo-google-fonts/inter';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { enableFreeze } from 'react-native-screens';
import { initStorage } from '../src/api';
import { clearCache, prefetch } from '../src/cache';
import { AuthProvider, useAuth } from '../src/auth';
import { Loading } from '../src/components/ui';
import { C } from '../src/theme';

enableFreeze(true); // screens that are not on top stop re-rendering, so scrolling and tab switches stay light

function Gate() {
  const { me, loading } = useAuth();
  const segments = useSegments();
  const router = useRouter();
  const onLogin = segments[0] === 'login';
  useEffect(() => {
    if (loading) return;
    if (me) prefetch(); else clearCache();
    if (!me && !onLogin) router.replace('/login');
    if (me && onLogin) router.replace('/');
  }, [me?.user.id, loading, onLogin, router]);
  if (loading) return <Loading />;
  return (
    <Stack screenOptions={{ headerShown: false, animation: 'fade', animationDuration: 160, freezeOnBlur: true, contentStyle: { backgroundColor: C.bg } }}>
      <Stack.Screen name="plans" options={{ presentation: 'modal' }} />
    </Stack>
  );
}

export default function Root() {
  const [ready, setReady] = useState(false);
  const [fontsLoaded] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold });
  useEffect(() => { void initStorage().finally(() => setReady(true)); }, []);
  if (!ready || !fontsLoaded) return <View style={{ flex: 1, backgroundColor: C.bg }} />;
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <AuthProvider><Gate /></AuthProvider>
    </SafeAreaProvider>
  );
}
