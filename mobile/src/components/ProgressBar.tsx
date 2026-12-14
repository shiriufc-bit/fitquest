import { View } from 'react-native';
import { colors, glow, radius } from '@/theme';

type Props = {
  /** De 0 a 1. */
  progress: number;
  /** Altura da barra (8 nas fichas, 10 no Treino concluído). */
  height?: number;
  accessibilityLabel?: string;
};

/** Barra de progresso vermelha com brilho. */
export function ProgressBar({ progress, height = 8, accessibilityLabel }: Props) {
  const p = Math.min(Math.max(progress, 0), 1);
  return (
    <View
      accessible={!!accessibilityLabel}
      accessibilityRole={accessibilityLabel ? 'progressbar' : undefined}
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={accessibilityLabel ? { min: 0, max: 100, now: Math.round(p * 100) } : undefined}
      style={{ height, borderRadius: radius.pill, backgroundColor: colors.track }}
    >
      {p > 0 ? (
        <View
          style={[
            { width: `${p * 100}%`, height, borderRadius: radius.pill, backgroundColor: colors.brandBright },
            glow(colors.brandBright, 12, 0.6),
          ]}
        />
      ) : null}
    </View>
  );
}
