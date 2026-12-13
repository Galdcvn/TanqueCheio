import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { FuelProvider, useFuel } from '../fuel/FuelContext';
import { SidebarProvider } from '../components/Sidebar';
import { Toast } from '../components/ui/Toast';
import Onboarding from '../screens/Onboarding';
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
        <RootContent />
      </FuelProvider>
    </SafeAreaProvider>
  );
}

function RootContent() {
  const { loading, onboardingCompleted } = useFuel();

  return (
    <SidebarProvider>
      <View style={styles.root}>
        <StatusBar style="light" />
        <TrackingKeepAwake />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: color.bg },
          }}
        />
        {!loading && !onboardingCompleted ? <Onboarding /> : null}
        <Toast />
      </View>
    </SidebarProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.bg },
});
