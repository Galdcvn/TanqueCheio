import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { FuelProvider } from '../fuel/FuelContext';
import { Toast } from '../components/ui/Toast';
import { TrackingKeepAwake } from '../tracking/TrackingKeepAwake';
import { color } from '../theme';

/**
 * Layout raiz. O `FuelProvider` fica aqui (e nao em cada rota) porque o estado
 * de combustao e singular: painel, calibracao e historico precisam enxergar
 * exatamente os mesmos numeros, senao a tela contradiz a si mesma.
 */
export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <FuelProvider>
        <View style={styles.root}>
          <StatusBar style="light" />
          <TrackingKeepAwake />
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: color.bg },
            }}
          />
          <Toast />
        </View>
      </FuelProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.bg },
});
