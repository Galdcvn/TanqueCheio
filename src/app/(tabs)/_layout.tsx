import { Tabs } from 'expo-router';
import { StyleSheet } from 'react-native';

import { Icon } from '../../components/Icon';
import type { IconName } from '../../components/Icon';
import { color } from '../../theme';

/**
 * Abas inferiores.
 *
 * Os icones vem de `<Icon>` (Path em SVG) em vez de glifo de Text: nenhuma
 * dependencia nativa nova, e o mesmo desenho no Android, iOS e Web. O layout e
 * o mesmo do menu superior que existia antes: Painel, Rastrear, Calibrar,
 * Trechos, Historico.
 */
export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: styles.bar,
        tabBarActiveTintColor: color.text,
        tabBarInactiveTintColor: color.textMuted,
        sceneStyle: { backgroundColor: color.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Painel', ...tabIcon('dashboard') }} />
      <Tabs.Screen name="rastrear" options={{ title: 'Rastrear', ...tabIcon('radar') }} />
      <Tabs.Screen name="calibrar" options={{ title: 'Calibrar', ...tabIcon('tune') }} />
      <Tabs.Screen name="trechos" options={{ title: 'Trechos', ...tabIcon('route') }} />
      <Tabs.Screen name="historico" options={{ title: 'Histórico', ...tabIcon('list') }} />
      <Tabs.Screen name="backup" options={{ title: 'Backup', ...tabIcon('backup') }} />
    </Tabs>
  );
}

function tabIcon(name: IconName) {
  return {
    tabBarIcon: ({ color: tint }: { color: string }) => <Icon name={name} size={22} color={tint} />,
  };
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: color.surface,
    borderTopColor: color.border,
  },
});