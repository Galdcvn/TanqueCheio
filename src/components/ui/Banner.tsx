import { StyleSheet, Text, View } from 'react-native';

import { color, radius, spacing } from '../../theme';

type Tone = 'info' | 'warn' | 'bad' | 'good';

type BannerProps = {
  tone: Tone;
  children: string;
  testID?: string;
};

/**
 * Faixa de aviso/erro dentro de um cartão. Antes these eram três estilos
 * duplicados (`bannerWarn`, `bannerBad`, `notice`) espalhados por telas
 * diferentes, com cores de fundo quase iguais.
 *
 * Só `warn` e `bad` ganham fundo tintado: são os casos que o usuário precisa
 * notar antes de rolar. Os demais usam a superfície neutra e se distinguem pela
 * cor do texto.
 */
export function Banner({ tone, children, testID }: BannerProps) {
  return (
    <View
      style={[
        styles.base,
        tone === 'warn' ? styles.tintedWarn : null,
        tone === 'bad' ? styles.tintedBad : null,
      ]}
      accessibilityRole="alert"
      testID={testID}
    >
      <Text
        style={[
          styles.text,
          tone === 'info' ? styles.info : null,
          tone === 'warn' ? styles.warn : null,
          tone === 'bad' ? styles.bad : null,
          tone === 'good' ? styles.good : null,
        ]}
      >
        {children}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radius.md,
    padding: spacing.md,
    backgroundColor: color.surfaceAlt,
  },
  text: { fontSize: 13, lineHeight: 18, color: color.textBody },
  tintedWarn: { backgroundColor: color.surfaceWarn },
  tintedBad: { backgroundColor: color.surfaceBad },
  info: { color: color.info },
  warn: { color: color.warn },
  bad: { color: color.bad },
  good: { color: color.good },
});