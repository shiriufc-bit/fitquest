import { Stack } from 'expo-router';
import { colors } from '@/theme';

/**
 * Treino em andamento, sem barra de baixo.
 * Ficha em andamento e Treino concluído não voltam com gesto: a saída é pelo X (com confirmação)
 * ou pelo botão "Voltar ao início".
 */
export default function TreinoLayout() {
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
      <Stack.Screen name="index" options={{ gestureEnabled: false }} />
      <Stack.Screen name="tecnica/[id]" />
      <Stack.Screen name="concluido" options={{ gestureEnabled: false, animation: 'fade' }} />
    </Stack>
  );
}
