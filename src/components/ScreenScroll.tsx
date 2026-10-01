import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { color, spacing } from '../theme';

/**
 * Container de rolagem das telas.
 *
 * Existe por dois motivos:
 * - cada rota tem sua propria rolagem, em vez de uma rolagem unica por tras das
 *   abas (ScrollView dentro de ScrollView nao rola);
 * - o `paddingTop` vem do inset da barra de status, porque o app roda com
 *   `edgeToEdgeEnabled` e o conteudo ficaria embaixo do relogio.
 */
export function ScreenScroll({
  title,
  subtitle,
  action,
  testID,
  children,
}: {
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  testID?: string;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 32 },
      ]}
      testID={testID}
    >
      {title ? (
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text style={styles.title}>{title}</Text>
            {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
          </View>
          {action}
        </View>
      ) : null}
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.bg },
  content: { paddingHorizontal: spacing.lg, gap: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  headerText: { flex: 1 },
  title: { color: color.text, fontSize: 20, fontWeight: '800' },
  subtitle: { color: color.textMuted, fontSize: 12, marginTop: 2 },
});
