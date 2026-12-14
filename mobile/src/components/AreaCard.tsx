import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { areaColor, cardShadow, colors, radius, type, withAlpha, type Area } from '@/theme';
import { Icon, type IconName } from './Icon';
import { ProgressRing } from './ProgressRing';

const areaIcon: Record<Area, IconName> = {
  musculacao: 'dumbbell',
  corrida: 'run',
  kids: 'star',
};

type Props = {
  area: Area;
  title: string;
  /** Linha de apoio, ex.: "Peito e tríceps" ou "8 de 12 km". */
  subtitle?: string;
  /** Rótulo em maiúsculas acima do subtítulo (só no bloco alto), ex.: "HOJE". */
  eyebrow?: string;
  /** Progresso da semana, de 0 a 1. */
  progress: number;
  /** Texto do anel, ex.: "3/4". */
  progressLabel: string;
  /** Texto pequeno do anel (só no bloco alto), ex.: "treinos". */
  progressSublabel?: string;
  /** Mostra o cadeado (Kids: acesso por PIN dos pais). */
  locked?: boolean;
  /** "tall": bloco de Musculação (2 linhas da grade). "small": Corrida e Kids. */
  variant?: 'tall' | 'small';
  /** Sem onPress o bloco não é um botão (Corrida e Kids por enquanto). */
  onPress?: () => void;
};

export function AreaCard({
  area,
  title,
  subtitle,
  eyebrow,
  progress,
  progressLabel,
  progressSublabel,
  locked = false,
  variant = 'small',
  onPress,
}: Props) {
  const color = areaColor[area];
  const tall = variant === 'tall';
  const a11yLabel = [title, eyebrow?.toLowerCase(), subtitle, `${progressLabel} ${progressSublabel ?? 'nesta semana'}`, locked ? 'protegido por PIN' : null]
    .filter(Boolean)
    .join(', ');

  const content = (
    <>
      <Rings color={color} tall={tall} />
      {tall ? (
        <>
          <View style={[styles.iconTile, { backgroundColor: withAlpha(color, 0.14), borderColor: withAlpha(color, 0.3) }]}>
            <Icon name={areaIcon[area]} size={24} color={color} strokeWidth={1.9} />
          </View>
          <ProgressRing size={104} stroke={9} progress={progress} color={color} label={progressLabel} labelSize={26} sublabel={progressSublabel} glow accessible={false} />
          <View style={{ gap: 5 }}>
            <Text style={type.titleM}>{title}</Text>
            <View>
              {eyebrow ? <Text style={[type.micro, { color }]}>{eyebrow}</Text> : null}
              {subtitle ? <Text style={type.caption}>{subtitle}</Text> : null}
            </View>
          </View>
        </>
      ) : (
        <>
          <View style={styles.smallTop}>
            <Icon name={areaIcon[area]} size={26} color={color} strokeWidth={1.9} />
            <ProgressRing size={50} stroke={5} progress={progress} color={color} trackOpacity={0.18} label={progressLabel} labelSize={12} glow accessible={false} />
          </View>
          <View style={styles.smallBottom}>
            <View style={{ flexShrink: 1 }}>
              <Text style={type.titleS}>{title}</Text>
              {subtitle ? <Text style={[type.caption, { fontSize: 12, lineHeight: 16 }]}>{subtitle}</Text> : null}
            </View>
            {locked ? <Icon name="lock" size={18} color={colors.textMuted} /> : null}
          </View>
        </>
      )}
    </>
  );

  const cardStyle = [
    styles.card,
    tall ? styles.tall : styles.small,
    { borderColor: withAlpha(color, tall ? 0.28 : 0.25) },
  ];

  if (!onPress) {
    return (
      <View style={cardStyle} accessible accessibilityLabel={a11yLabel}>
        {content}
      </View>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={a11yLabel}
      style={({ pressed }) => [...cardStyle, pressed && styles.pressed]}
    >
      {content}
    </Pressable>
  );
}

/** Círculos concêntricos de fundo, cortados pela borda do bloco. */
function Rings({ color, tall }: { color: string; tall: boolean }) {
  const box = tall ? 190 : 130;
  const radii = tall ? [44, 66, 88] : [30, 48];
  const alphas = tall ? [0.16, 0.11, 0.07] : [0.16, 0.1];
  const offset = tall ? -64 : -44;
  return (
    <View
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[{ position: 'absolute', width: box, height: box, right: offset }, tall ? { top: offset } : { bottom: offset }]}
    >
      <Svg width={box} height={box}>
        {radii.map((r, i) => (
          <Circle key={r} cx={box / 2} cy={box / 2} r={r} stroke={withAlpha(color, alphas[i])} strokeWidth={1.5} fill="none" />
        ))}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    overflow: 'hidden',
    borderRadius: radius.block,
    borderWidth: 1,
    backgroundColor: colors.surface,
    justifyContent: 'space-between',
    ...cardShadow,
  },
  tall: {
    minHeight: 282,
    padding: 18,
    alignItems: 'flex-start',
  },
  small: {
    minHeight: 136,
    padding: 16,
    gap: 8,
  },
  iconTile: {
    width: 44,
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  smallBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    gap: 8,
  },
  pressed: {
    opacity: 0.85,
  },
});
