import { Tabs } from 'expo-router/tabs';
import { FloatingTabBar } from '@/components/FloatingTabBar';
import { colors } from '@/theme';

export default function TabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <FloatingTabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg } }}
    >
      <Tabs.Screen name="index" options={{ title: 'Início' }} />
      <Tabs.Screen name="conquistas" options={{ title: 'Conquistas' }} />
      <Tabs.Screen name="perfil" options={{ title: 'Perfil' }} />
      {/* Musculação abre pela Início e mantém a aba Início acesa. */}
      <Tabs.Screen name="musculacao" options={{ title: 'Musculação', href: null }} />
    </Tabs>
  );
}
