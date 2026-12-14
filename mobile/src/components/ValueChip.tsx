import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, type TextInputInstance } from 'react-native';
import { colors, fonts, minTouch } from '@/theme';

type Props = {
  value: number | null;
  /** Texto depois do número, ex.: "kg" ou "reps". */
  suffix: string;
  /** Mostrado quando não há número (ex.: "corpo" para peso do corpo). */
  emptyText?: string;
  /** Rótulo para o leitor de tela, ex.: "Peso". */
  accessibilityLabel: string;
  /** Recebe o número digitado, ou null se o campo ficou vazio. */
  onChange: (value: number | null) => void;
  /** Aceita casas decimais (peso). */
  decimal?: boolean;
};

/** Chip de valor editável (peso, repetições). Toque abre o teclado numérico. */
export function ValueChip({ value, suffix, emptyText, accessibilityLabel, onChange, decimal }: Props) {
  const input = useRef<TextInputInstance>(null);
  const [text, setText] = useState(value == null ? '' : String(value).replace('.', ','));
  const [editing, setEditing] = useState(false);

  const commit = () => {
    setEditing(false);
    const n = Number(text.replace(',', '.'));
    if (text.trim() === '' || Number.isNaN(n)) {
      onChange(null);
      setText('');
      return;
    }
    const clean = decimal ? Math.round(n * 10) / 10 : Math.round(n);
    onChange(clean);
    setText(String(clean).replace('.', ','));
  };

  const empty = text.trim() === '';
  return (
    <Pressable
      onPress={() => input.current?.focus()}
      style={[styles.chip, editing && styles.editing]}
      accessible={false}
    >
      <TextInput
        ref={input}
        value={text}
        onChangeText={(t) => setText(t.replace(decimal ? /[^0-9.,]/g : /[^0-9]/g, ''))}
        onFocus={() => setEditing(true)}
        onBlur={commit}
        onSubmitEditing={commit}
        keyboardType={decimal ? 'decimal-pad' : 'number-pad'}
        returnKeyType="done"
        selectTextOnFocus
        maxLength={5}
        placeholder={emptyText}
        placeholderTextColor={colors.text}
        accessibilityLabel={`${accessibilityLabel}${empty && emptyText ? `, ${emptyText}` : ''}`}
        accessibilityHint="Toque para editar"
        style={styles.input}
      />
      {!empty ? (
        <Text style={styles.suffix} importantForAccessibility="no">
          {suffix}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: minTouch,
    minWidth: 74,
    paddingHorizontal: 10,
    borderRadius: 14,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  editing: {
    borderColor: colors.brandBright,
  },
  input: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.text,
    padding: 0,
    margin: 0,
    minWidth: 18,
    textAlign: 'center',
  },
  suffix: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.text,
  },
});
