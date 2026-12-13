import { StyleSheet, View } from 'react-native';

import { spacing } from '../theme';
import { PermissionsCard } from '../components/PermissionsCard';
import Calibrations from './Calibrations';

/** Configurações reúne o que é ajuste do aparelho e o que é calibragem. */
export default function Configuracoes() {
  return (
    <View style={styles.wrap}>
      <PermissionsCard />
      <Calibrations />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md },
});
