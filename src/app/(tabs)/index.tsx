import { Pressable, StyleSheet, Text } from 'react-native';

import { ScreenScroll } from '../../components/ScreenScroll';
import Dashboard from '../../screens/Dashboard';
import { useFuel } from '../../fuel/FuelContext';
import { color, radius, spacing } from '../../theme';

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
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    backgroundColor: color.surface,
  },
  refreshText: { color: color.textMuted, fontWeight: '600', fontSize: 12 },
});
