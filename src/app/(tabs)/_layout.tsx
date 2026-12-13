import { Tabs } from 'expo-router';
import { StyleSheet } from 'react-native';

import { Icon } from '../../components/Icon';
import type { IconName } from '../../components/Icon';
import { color } from '../../theme';

/**
 * Abas inferiores.
 *
 * A ordem segue o fluxo de uso: ver o painel, abastecer, dirigir, trocar de
 * veículo, conferir o histórico e ajustar configurações. Backup não entra na
 * barra: ele fica apenas na sidebar, de propósito.
 */
export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: styles.bar,
        tabBarActiveTintColor: color.text,
        tabBarInactiveTintColor: color.textMuted,
        tabBarLabelStyle: styles.label,
        sceneStyle: { backgroundColor: color.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Painel', ...tabIcon('dashboard') }} />
      <Tabs.Screen
        name="abastecimento"
        options={{ title: 'Abastecimento', ...tabIcon('fuel') }}
      />
      <Tabs.Screen name="dirigir" options={{ title: 'Dirigir', ...tabIcon('route') }} />
      <Tabs.Screen name="veiculos" options={{ title: 'Veículos', ...tabIcon('car') }} />
      <Tabs.Screen name="historico" options={{ title: 'Histórico', ...tabIcon('list') }} />
      <Tabs.Screen
        name="configuracoes"
        options={{ title: 'Configurações', ...tabIcon('tune') }}
      />
      <Tabs.Screen name="backup" options={{ href: null }} />
    </Tabs>
  );
}

function tabIcon(name: IconName) {
  return {
    tabBarIcon: ({ color: tint }: { color: string }) => <Icon name={name} size={21} color={tint} />,
  };
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: color.surface,
    borderTopColor: color.border,
  },
  label: { fontSize: 9, fontWeight: '600' },
});
