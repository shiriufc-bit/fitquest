import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radius, withAlpha } from '@/theme';
import { plural } from '@/utils/format';
import { Icon } from './Icon';

/** Pílula vermelha com chama: dias seguidos de treino. */
export function StreakChip({ days }: { days: number }) {
  const text = plural(days, 'dia', 'dias');
  return (
    <View style={styles.chip} accessible accessibilityLabel={`Sequência de ${text} seguidos`}>
      <Icon name="flame" size={18} color={colors.brandBright} strokeWidth={2} />
      <Text style={styles.text}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    backgroundColor: withAlpha(colors.brandBright, 0.12),
    borderWidth: 1,
    borderColor: withAlpha(colors.brandBright, 0.28),
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  text: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.brandBright,
  },
});
