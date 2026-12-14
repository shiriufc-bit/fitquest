import type { ReactNode } from 'react';
import { Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { colors, contourGlow, fonts } from '@/theme';

type Props = {
  /** Diâmetro em pontos (104 Musculação, 50 Corrida/Kids, 76 Ficha do dia, 148 Concluído). */
  size: number;
  /** Espessura do traço (9, 5, 8, 12). */
  stroke: number;
  /** De 0 a 1. */
  progress: number;
  color?: string;
  /** Cor do trilho; padrão: a cor do anel com opacidade 0,16. */
  trackColor?: string;
  trackOpacity?: number;
  /** Texto grande no centro, ex.: "3/4". */
  label?: string;
  /** Texto pequeno abaixo do rótulo, ex.: "treinos". */
  sublabel?: string;
  labelColor?: string;
  labelSize?: number;
  /** Conteúdo livre no centro (ícone de play, check). Substitui label/sublabel. */
  children?: ReactNode;
  /** Brilho colorido em volta do anel. */
  glow?: boolean;
  /** Lido pelo leitor de tela antes da porcentagem, ex.: "Musculação, 3 de 4 treinos". */
  accessibilityLabel?: string;
  /** Use false quando o anel fica dentro de um botão que já descreve o progresso. */
  accessible?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function ProgressRing({
  size,
  stroke,
  progress,
  color = colors.brandBright,
  trackColor,
  trackOpacity = 0.16,
  label,
  sublabel,
  labelColor = colors.text,
  labelSize,
  children,
  glow = false,
  accessibilityLabel,
  accessible = true,
  style,
}: Props) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = Math.min(Math.max(progress, 0), 1);
  const center = size / 2;

  return (
    <View
      accessible={accessible}
      accessibilityRole={accessible ? 'progressbar' : undefined}
      accessibilityLabel={accessible ? accessibilityLabel : undefined}
      accessibilityValue={accessible ? { min: 0, max: 100, now: Math.round(p * 100) } : undefined}
      importantForAccessibility={accessible ? 'yes' : 'no-hide-descendants'}
      style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, style]}
    >
      <View style={[{ position: 'absolute', width: size, height: size }, glow ? contourGlow(color) : null]}>
        <Svg width={size} height={size} style={{ transform: [{ rotate: '-90deg' }] }}>
          <Circle
            cx={center}
            cy={center}
            r={r}
            stroke={trackColor ?? color}
            strokeOpacity={trackColor ? 1 : trackOpacity}
            strokeWidth={stroke}
            fill="none"
          />
          {p > 0 && (
            <Circle
              cx={center}
              cy={center}
              r={r}
              stroke={color}
              strokeWidth={stroke}
              fill="none"
              strokeLinecap="round"
              strokeDasharray={`${c * p} ${c}`}
            />
          )}
        </Svg>
      </View>
      {children ??
        (label ? (
          <View style={{ alignItems: 'center' }}>
            <Text
              maxFontSizeMultiplier={1.2}
              style={{ color: labelColor, fontFamily: fonts.title, fontSize: labelSize ?? Math.round(size * 0.25) }}
            >
              {label}
            </Text>
            {sublabel ? (
              <Text maxFontSizeMultiplier={1.2} style={{ color: colors.textMuted, fontFamily: fonts.medium, fontSize: 11, marginTop: 1 }}>
                {sublabel}
              </Text>
            ) : null}
          </View>
        ) : null)}
    </View>
  );
}
