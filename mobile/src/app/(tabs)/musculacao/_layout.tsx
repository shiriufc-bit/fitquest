import { Stack } from 'expo-router';
import { colors } from '@/theme';

/** Área Musculação: Ficha do dia e Meu plano, com a barra de baixo visível. */
export default function MusculacaoLayout() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />;
}
