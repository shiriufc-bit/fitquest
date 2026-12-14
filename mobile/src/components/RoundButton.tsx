import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { colors, fonts, minTouch, radius } from '@/theme';
import { Icon, type IconName } from './Icon';

type Props = {
  icon: IconName;
  /** Lido pelo leitor de tela. Obrigatório: o botão pode ter só ícone. */
  accessibilityLabel: string;
  onPress?: () => void;
  /** Texto ao lado do ícone (vira pílula), ex.: "Ficha". */
  label?: string;
  /** Conteúdo depois do texto (ex.: seta). */
  trailing?: ReactNode;
  iconColor?: string;
  disabled?: boolean;
};

/** Botão redondo de 44 do topo das telas (voltar, fechar) ou pílula com texto ("Meu plano"). */
export function RoundButton({ icon, accessibilityLabel, onPress, label, trailing, iconColor = colors.text, disabled }: Props) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [styles.base, label ? styles.pill : styles.circle, pressed && { opacity: 0.75 }]}
    >
      <Icon name={icon} size={label ? 18 : 22} color={iconColor} strokeWidth={2.2} />
      {label ? <Text style={styles.label}>{label}</Text> : null}
      {trailing}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: minTouch,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  circle: {
    width: minTouch,
  },
  pill: {
    paddingLeft: 12,
    paddingRight: 12,
    paddingVertical: 6,
    gap: 8,
  },
  label: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.text,
  },
});
