import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { cardShadow, colors, radius, type, withAlpha } from '@/theme';
import { Icon } from './Icon';
import { Thumb } from './Thumb';

export type ExerciseRowState = 'pending' | 'current' | 'done';

const stateLabel: Record<ExerciseRowState, string> = {
  pending: 'pendente',
  current: 'em andamento',
  done: 'feito',
};

type Props = {
  name: string;
  /** Meta do exercício, ex.: "4 × 10 · 40 kg". */
  meta: string;
  thumbUrl?: string;
  /**
   * pending: linha com miniatura.
   * done: linha recolhida com check, texto apagado.
   * current: cartão expandido com borda vermelha; o conteúdo vem em children.
   */
  state?: ExerciseRowState;
  /**
   * "list" (Ficha do dia): linha de 50 com miniatura de 38, sem estado.
   * "workout" (Ficha em andamento): linhas de 48/56 e os três estados.
   */
  variant?: 'list' | 'workout';
  /** Conteúdo à direita do nome no cartão expandido (ex.: SetChips). */
  headerRight?: ReactNode;
  /** Corpo do cartão expandido (vídeo, peso, reps, botão). */
  children?: ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
};

export function ExerciseRow({
  name,
  meta,
  thumbUrl,
  state = 'pending',
  variant = 'workout',
  headerRight,
  children,
  onPress,
  style,
}: Props) {
  if (variant === 'workout' && state === 'current') {
    return (
      <View style={[styles.current, style]}>
        <View style={styles.currentHeader}>
          <Text style={[type.section, { flexShrink: 1 }]} accessibilityRole="header" accessibilityLabel={`${name}, ${meta}, ${stateLabel.current}`}>
            {name}
          </Text>
          {headerRight}
        </View>
        {children}
      </View>
    );
  }

  const done = variant === 'workout' && state === 'done';
  const a11yLabel = variant === 'list' ? `${name}, ${meta}` : `${name}, ${meta}, ${stateLabel[state]}`;

  const body = (
    <>
      {done ? (
        <View style={styles.check}>
          <Icon name="check" size={14} color={colors.onBrand} strokeWidth={3.2} />
        </View>
      ) : (
        <Thumb uri={thumbUrl} size={variant === 'list' ? 38 : 40} />
      )}
      <Text style={[type.body, styles.name, done && { color: colors.textMuted }]}>{name}</Text>
      <Text style={[type.caption, styles.meta]}>{meta}</Text>
    </>
  );

  const rowStyle = [
    styles.row,
    variant === 'list' ? styles.listRow : done ? styles.doneRow : styles.pendingRow,
    style,
  ];

  if (!onPress) {
    return (
      <View style={rowStyle} accessible accessibilityLabel={a11yLabel}>
        {body}
      </View>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={a11yLabel}
      accessibilityHint={variant === 'workout' ? 'Abre este exercício' : undefined}
      style={({ pressed }) => [...rowStyle, pressed && { opacity: 0.8 }]}
    >
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderRadius: radius.row,
    paddingVertical: 5,
  },
  listRow: {
    minHeight: 50,
    paddingLeft: 6,
    paddingRight: 14,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  pendingRow: {
    minHeight: 56,
    paddingLeft: 8,
    paddingRight: 14,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  doneRow: {
    minHeight: 48,
    paddingHorizontal: 14,
    borderColor: 'rgba(255,255,255,0.05)',
  },
  name: {
    flex: 1,
  },
  meta: {
    textAlign: 'right',
    flexShrink: 1,
  },
  check: {
    width: 24,
    height: 24,
    borderRadius: radius.pill,
    backgroundColor: colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  current: {
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.brandBright,
    borderRadius: radius.card,
    padding: 12,
    gap: 10,
    boxShadow: `0px 0px 0px 4px ${withAlpha(colors.brandBright, 0.1)}, ${cardShadow.boxShadow as string}`,
  },
  currentHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 2,
  },
});
