import { StyleSheet, Text, View } from 'react-native';

import {
  fmtKm,
  fmtLiters,
  fmtOdometer,
  formatDateTime,
} from '../fuel/format';
import { useFuel } from '../fuel/FuelContext';
import type { TankAdjustment } from '../fuel/types';
import { color, spacing } from '../theme';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { RefuelHistory } from '../components/RefuelHistory';

/**
 * Histórico geral: abastecimentos, correções de nível e distâncias manuais.
 *
 * O ponto importante de arquitetura: o painel não guarda estado próprio. Ele é
 * sempre `replay` do histórico, então editar ou apagar um registro aqui
 * recalcula tudo sozinho depois do reload.
 */
export default function History() {
  const { adjustments, manualDistances, removeRecord } = useFuel();

  // Sem ScrollView próprio: a rota já rola dentro de <ScreenScroll>.
  return (
    <View style={styles.wrap}>
      <RefuelHistory title="Abastecimentos" />

      <Text style={styles.h2}>Correções de nível</Text>
      {adjustments.length === 0 ? <Text style={styles.dim}>Nenhuma correção.</Text> : null}
      {adjustments.map((a: TankAdjustment) => (
        <Card key={a.id}>
          <Text style={styles.text}>Nível definido em {fmtLiters(a.litersSet)}</Text>
          <Text style={styles.dim}>
            {formatDateTime(a.createdAt)} — {fmtOdometer(a.odometerMeters ?? 0)}
          </Text>
          <Button
            label="Excluir"
            onPress={() => void removeRecord('tank_adjustments', a.id)}
            variant="danger"
            compact
          />
        </Card>
      ))}

      <Text style={styles.h2}>Distâncias manuais</Text>
      {manualDistances.length === 0 ? (
        <Text style={styles.dim}>Nenhuma entrada manual.</Text>
      ) : (
        manualDistances.map((d) => (
          <Card key={d.id}>
            <Text style={styles.text}>+{fmtKm(d.meters / 1000)}</Text>
            <Text style={styles.dim}>
              {formatDateTime(d.createdAt)} — {fmtOdometer(d.odometerMeters ?? 0)}
            </Text>
            <Button
              label="Excluir"
              onPress={() => void removeRecord('manual_distances', d.id)}
              variant="danger"
              compact
            />
          </Card>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md, paddingBottom: spacing.lg },
  h2: { color: color.text, fontSize: 15, fontWeight: '700', marginTop: spacing.sm },
  text: { color: color.textBody, fontSize: 14 },
  dim: { color: color.textMuted, fontSize: 12 },
});
