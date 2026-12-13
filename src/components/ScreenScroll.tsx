import { type ReactNode, useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { color, spacing } from '../theme';
import { SidebarButton } from './Sidebar';

/**
 * Container de rolagem das telas.
 *
 * Existe por dois motivos:
 * - cada rota tem a sua propria rolagem, em vez de uma rolagem unica por tras das
 *   abas (ScrollView dentro de ScrollView nao rola);
 * - o `paddingTop` vem do inset da barra de status, porque o app roda com
 *   `edgeToEdgeEnabled` e o conteudo ficaria embaixo do relogio.
 *
 * O `onRefresh` vira o RefreshControl nativo: puxar para baixo e o gesto que a
 * pessoa ja espera numa lista, e dispensa um botao "Atualizar" fixo no cabecalho
 * que competia com o titulo por espaco.
 */
export function ScreenScroll({
  title,
  subtitle,
  onRefresh,
  testID,
  children,
}: {
  title?: string;
  subtitle?: string;
  onRefresh?: () => Promise<unknown> | unknown;
  testID?: string;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = useCallback(async () => {
    if (!onRefresh) return;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  }, [onRefresh]);

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top + spacing.md, paddingBottom: insets.bottom + spacing.lg * 2 },
      ]}
      testID={testID}
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void handleRefresh()}
            tintColor={color.textMuted}
            colors={[color.accent]}
            progressBackgroundColor={color.surface}
          />
        ) : undefined
      }
    >
      {title ? (
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text style={styles.title}>{title}</Text>
            {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
          </View>
          <SidebarButton />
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