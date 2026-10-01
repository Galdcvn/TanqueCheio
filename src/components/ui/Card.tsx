import type { ReactNode } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { color, radius, spacing } from '../../theme';

type CardProps = {
  title?: string;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

/**
 * Painel de conteúdo. Existia como `card` em umas telas e `panel` em outras, com
 * estilos levemente diferentes — o que fazia o app parecer com telas coladas.
 */
export function Card({ title, children, style, testID }: CardProps) {
  return (
    <View style={[styles.card, style]} testID={testID}>
      {title ? <Text style={styles.title}>{title}</Text> : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: color.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.md,
  },
  title: { color: color.text, fontSize: 16, fontWeight: '700' },
});