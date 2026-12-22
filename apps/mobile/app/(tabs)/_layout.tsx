import { Tabs } from 'expo-router';
import { Icon } from '../../src/components/Icon';
import { C, F } from '../../src/theme';

const tab = (title: string, icon: string) => ({
  title,
  tabBarIcon: ({ color }: { color: string }) => <Icon name={icon} size={22} color={color} />,
});

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false, freezeOnBlur: true, lazy: true, tabBarActiveTintColor: C.ink, tabBarInactiveTintColor: C.ink3, tabBarLabelStyle: { fontFamily: F.medium, fontSize: 11 }, tabBarStyle: { borderTopColor: C.line, backgroundColor: C.bg }, sceneStyle: { backgroundColor: C.bg } }}>
      <Tabs.Screen name="index" options={tab('Home', 'home')} />
      <Tabs.Screen name="photos" options={tab('Photos', 'image')} />
      <Tabs.Screen name="bts" options={tab('BTS', 'film')} />
      <Tabs.Screen name="account" options={tab('Account', 'user')} />
    </Tabs>
  );
}
