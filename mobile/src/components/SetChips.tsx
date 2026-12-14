import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radius } from '@/theme';
import { Icon } from './Icon';

type Props = {
  /** Quantas séries o exercício tem. */
  total: number;
  /** Série i feita? Mesmo tamanho de total (posições a mais são ignoradas). */
  done: boolean[];
  /** Toque numa série: marca ou desmarca. Sem onToggle os chips só mostram o estado. */
  onToggle?: (index: number) => void;
};

/**
 * Chips das séries no cabeçalho do exercício atual.
 * Feita: vermelho com check. Próxima: contorno branco. Outras: contorno cinza.
 * O chip visível tem 28 de altura; a área de toque chega a 44 com hitSlop.
 */
export function SetChips({ total, done, onToggle }: Props) {
  const next = Array.from({ length: total }, (_, i) => i).find((i) => !done[i]);
  return (
    <View style={styles.row}>
      {Array.from({ length: total }, (_, i) => {
        const isDone = !!done[i];
        const isNext = i === next;
        const label = `Série ${i + 1}, ${isDone ? 'feita' : 'pendente'}`;
        const chip = (
          <View style={[styles.chip, isDone ? styles.done : isNext ? styles.next : styles.pending]}>
            <Text maxFontSizeMultiplier={1.2} style={[styles.text, !isDone && !isNext && { color: colors.textMuted }]}>
              {i + 1}
            </Text>
            {isDone ? <Icon name="check" size={11} color={colors.onBrand} strokeWidth={3.4} /> : null}
          </View>
        );
        if (!onToggle) {
          return (
            <View key={i} accessible accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{ checked: isDone }}>
              {chip}
            </View>
          );
        }
        return (
          <Pressable
            key={i}
            onPress={() => onToggle(i)}
            hitSlop={{ top: 8, bottom: 8, left: 3, right: 3 }}
            accessibilityRole="checkbox"
            accessibilityLabel={label}
            accessibilityState={{ checked: isDone }}
            accessibilityHint={isDone ? 'Desmarca a série' : 'Marca a série como feita'}
          >
            {chip}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: 6,
  },
  chip: {
    minWidth: 40,
    height: 28,
    paddingHorizontal: 8,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  done: {
    backgroundColor: colors.brand,
  },
  next: {
    borderWidth: 2,
    borderColor: colors.text,
  },
  pending: {
    borderWidth: 2,
    borderColor: colors.track,
  },
  text: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.text,
  },
});
