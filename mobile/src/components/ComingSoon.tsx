import { Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, space, type } from '@/theme';

/** Tela vazia para abas que ainda não foram desenhadas (Conquistas, Perfil). */
export function ComingSoon({ title }: { title: string }) {
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ paddingHorizontal: space.screen, paddingTop: 24, gap: 6 }}>
        <Text style={type.titleXL} accessibilityRole="header">
          {title}
        </Text>
        <Text style={type.bodyRegular}>Esta tela ainda não foi desenhada.</Text>
      </View>
    </SafeAreaView>
  );
}
