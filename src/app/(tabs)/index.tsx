import { Pressable, StyleSheet, Text } from 'react-native';

import { ScreenScroll } from '../../components/ScreenScroll';
import Dashboard from '../../screens/Dashboard';
import { useFuel } from '../../fuel/FuelContext';

export default function PainelRoute() {
  const { reload } = useFuel();

  return (
    <ScreenScroll
      title="TanqueCheio Moto"
      subtitle="Rastreador de distancia e combustivel"
      action={
        <Pressable style={styles.refresh} onPress={() => void reload()}>
          <Text style={styles.refreshText}>Atualizar</Text>
        </Pressable>
      }
    >
      <Dashboard />
    </ScreenScroll>
  );
}

const styles = StyleSheet.create({
  refresh: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: '#181b22',
  },
  refreshText: { color: '#9ca3af', fontWeight: '600', fontSize: 12 },
});
