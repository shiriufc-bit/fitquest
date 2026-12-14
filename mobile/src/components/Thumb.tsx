import { Image } from 'expo-image';
import { View } from 'react-native';
import { colors, radius } from '@/theme';

/** Miniatura do exercício. Sem URL mostra o espaço cinza do protótipo. */
export function Thumb({ uri, size = 38 }: { uri?: string; size?: number }) {
  const style = { width: size, height: size, borderRadius: size >= 40 ? radius.thumb : 11, backgroundColor: colors.surfaceRaised };
  if (!uri) return <View style={style} />;
  return <Image source={{ uri }} style={style} contentFit="cover" transition={150} accessible={false} />;
}
