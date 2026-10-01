import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { color, hitSlop, radius, spacing, touchTarget } from '../../theme';

type Variant = 'primary' | 'ghost' | 'danger';

type ButtonProps = {
  label: string;
  onPress: () => void;
  variant?: Variant;
  disabled?: boolean;
  busy?: boolean;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  accessibilityLabel?: string;
  accessibilityHint?: string;
};

/**
 * Botão com três variantes. O `styles.press` no `:disabled` é o feedback de
 * toque sem depended de plataforma; o ripple fica por conta do Android.
 *
 * `compact` reduz a altura para caber em linha, mas nunca abaixo de 44px: o
 * alvo de toque é o que importa, não a densidade visual.
 */
export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  busy = false,
  compact = false,
  style,
  testID,
  accessibilityLabel,
  accessibilityHint,
}: ButtonProps) {
  const inert = disabled || busy;

  return (
    <Pressable
      style={({ pressed }) => [
        styles.base,
        variant === 'primary' ? styles.primary : null,
        variant === 'ghost' ? styles.ghost : null,
        variant === 'danger' ? styles.danger : null,
        compact ? styles.compact : null,
        inert ? styles.inert : null,
        pressed && !inert ? styles.pressed : null,
        style,
      ]}
      onPress={onPress}
      disabled={inert}
      hitSlop={compact ? hitSlop : undefined}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inert, busy }}
    >
      <View style={styles.inner}>
        {busy ? <ActivityIndicator size="small" color={color.textOnAccent} /> : null}
        <Text style={variant === 'ghost' ? styles.ghostText : styles.text}>{label}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: touchTarget,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  inner: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  compact: { paddingHorizontal: spacing.md, minHeight: touchTarget - 8 },
  primary: { backgroundColor: color.accent },
  ghost: { borderWidth: 1, borderColor: color.borderStrong },
  danger: { backgroundColor: color.danger },
  text: { color: color.textOnAccent, fontWeight: '700' },
  ghostText: { color: color.textBody, fontWeight: '600' },
  inert: { opacity: 0.5 },
  pressed: { opacity: 0.75 },
});