import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import { colors, fonts, glow } from '@/theme';
import { Icon, type IconName } from './Icon';

type Variant = 'brand' | 'dark';

type Props = {
  label: string;
  icon?: IconName;
  onPress?: () => void;
  /** brand: vermelho com texto branco ("Finalizar treino"). dark: preto sobre o cartão vermelho ("Começar treino"). */
  variant?: Variant;
  disabled?: boolean;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
};

export function PrimaryButton({ label, icon, onPress, variant = 'brand', disabled, accessibilityHint, style }: Props) {
  const iconColor = variant === 'dark' ? colors.brandBright : colors.onBrand;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [
        styles.base,
        variant === 'brand' ? styles.brand : styles.dark,
        pressed && { opacity: 0.85 },
        disabled && { opacity: 0.5 },
        style,
      ]}
    >
      {icon ? <Icon name={icon} size={icon === 'play' ? 16 : 18} color={iconColor} strokeWidth={2.4} /> : null}
      <Text style={[styles.label, variant === 'brand' && { color: colors.onBrand }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 56,
    borderRadius: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  brand: {
    backgroundColor: colors.brand,
    ...glow(colors.brandBright, 28, 0.3),
  },
  dark: {
    backgroundColor: colors.bg,
  },
  label: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text,
    textAlign: 'center',
  },
});
