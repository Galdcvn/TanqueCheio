import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { ScreenScroll } from '../../components/ScreenScroll';
import { useFuel } from '../../fuel/FuelContext';
import Trips from '../../screens/Trips';

export default function TrechosRoute() {
  const { reload } = useFuel();
  // Token local: cada toque em "Atualizar" recarrega a lista de trechos sem
  // precisar que a tela receba props de fora.
  const [token, setToken] = useState(0);
  const refresh = useCallback(() => {
    setToken((n) => n + 1);
    void reload();
  }, [reload]);

  return (
    <ScreenScroll
      title="Trechos"
      subtitle="Cada viagem registrada pelo GPS"
      action={
        <Pressable style={styles.refresh} onPress={refresh}>
          <Text style={styles.refreshText}>Atualizar</Text>
        </Pressable>
      }
    >
      <Trips reloadToken={token} />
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
