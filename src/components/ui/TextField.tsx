import { StyleSheet, Text, TextInput, View, type StyleProp, type TextStyle } from 'react-native';

import { color, radius, spacing, touchTarget } from '../../theme';

type TextFieldProps = {
  label?: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  align?: 'left' | 'right';
  /** Rótulo acessível, quando o texto visível do label não basta. */
  accessibilityLabel?: string;
  style?: StyleProp<TextStyle>;
  testID?: string;
  keyboardType?: 'decimal-pad' | 'default' | 'name-phone-pad' | 'number-pad';
};

/**
 * Campo decimal com rótulo. O teclado é sempre `decimal-pad`, porque todo
 * número do app é LITROS ou KM e o usuário digita vírgula no teclado pt-BR —
 * os componentes que usavam `numeric` quebravam isso.
 */
export function TextField({
  label,
  value,
  onChangeText,
  placeholder,
  align = 'left',
  accessibilityLabel,
  style,
  testID,
  keyboardType,
}: TextFieldProps) {
  const input = (
    <TextInput
      style={[styles.input, align === 'right' ? styles.alignRight : null, style]}
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor={color.textFaint}
      keyboardType={keyboardType ?? 'decimal-pad'}
      accessibilityLabel={accessibilityLabel ?? label}
      testID={testID}
    />
  );

  if (!label) return input;

  return (
    <View style={styles.wrapped}>
      <Text style={styles.label}>{label}</Text>
      {input}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapped: { gap: spacing.xs },
  label: { color: color.textMuted, fontSize: 12 },
  input: {
    backgroundColor: color.input,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: color.border,
    color: color.text,
    paddingHorizontal: spacing.md,
    minHeight: touchTarget,
    fontSize: 15,
  },
  alignRight: { textAlign: 'right' },
});