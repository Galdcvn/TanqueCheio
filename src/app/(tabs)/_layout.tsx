import { Tabs } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

/**
 * Abas inferiores.
 *
 * Os icones sao desenhados com View/Text em vez de uma fonte de icones: assim
 * nao entra nenhuma dependencia nativa nova (que exigiria rebuild) so para
 * desenhar cinco glifos. O layout e o mesmo do menu superior que existia
 * antes: Painel, Rastrear, Calibrar, Trechos, Historico.
 */
export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: styles.bar,
        tabBarActiveTintColor: '#fff',
        tabBarInactiveTintColor: '#9ca3af',
        sceneStyle: { backgroundColor: '#0f1115' },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Painel',
          tabBarIcon: ({ color }) => <Glyph char="▤" color={color} />,
        }}
      />
      <Tabs.Screen
        name="rastrear"
        options={{
          title: 'Rastrear',
          tabBarIcon: ({ color }) => <Glyph char="◎" color={color} />,
        }}
      />
      <Tabs.Screen
        name="calibrar"
        options={{
          title: 'Calibrar',
          tabBarIcon: ({ color }) => <Glyph char="⚖" color={color} />,
        }}
      />
      <Tabs.Screen
        name="trechos"
        options={{
          title: 'Trechos',
          tabBarIcon: ({ color }) => <Glyph char="⛁" color={color} />,
        }}
      />
      <Tabs.Screen
        name="historico"
        options={{
          title: 'Historico',
          tabBarIcon: ({ color }) => <Glyph char="≡" color={color} />,
        }}
      />
    </Tabs>
  );
}

function Glyph({ char, color }: { char: string; color: string }) {
  return (
    <View style={styles.glyphWrap}>
      <Text style={[styles.glyph, { color }]}>{char}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: '#181b22',
    borderTopColor: '#2a2f3a',
  },
  glyphWrap: { alignItems: 'center', justifyContent: 'center' },
  glyph: { fontSize: 18, lineHeight: 22 },
});
