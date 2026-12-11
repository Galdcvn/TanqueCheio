import { useEffect, useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';

import TanqueTracking from '../../modules/tanque-tracking';
import type { TripSummary } from '../../modules/tanque-tracking';
import { fmtBRL, fmtKm, fmtLiters, fmtOdometer, fmtPricePerLiter, formatDateTime, parseDecimal } from '../fuel/format';
import { useFuel } from '../fuel/FuelContext';
import type { Refuel, TankAdjustment } from '../fuel/types';
import { color, spacing } from '../theme';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { TextField } from '../components/ui/TextField';

/**
 * RF7: historico com edicao e exclusao.
 *
 * O ponto importante de arquitetura: o painel nao guarda estado proprio. Ele e
 * sempre `replay` do historico, entao editar ou apagar um registro aqui
 * recalcula tudo sozinho depois do reload.
 */
export default function History() {
  const { refuels, adjustments, manualDistances, updateRefuel, removeRecord } = useFuel();
  const [editingRefuel, setEditingRefuel] = useState<Refuel | null>(null);
  const [liters, setLiters] = useState('');
  const [cost, setCost] = useState('');
  const [isFull, setIsFull] = useState(true);

  const startEdit = (r: Refuel) => {
    setEditingRefuel(r);
    setLiters(String(r.liters).replace('.', ','));
    setCost(r.totalCost != null && Number.isFinite(r.totalCost) ? String(r.totalCost).replace('.', ',') : '');
    setIsFull(r.isFull);
  };

  const save = async () => {
    if (!editingRefuel) return;
    const v = parseDecimal(liters);
    if (!(v > 0)) return;
    const c = cost.trim() === '' ? null : parseDecimal(cost);
    if (c !== null && (!Number.isFinite(c) || c < 0)) return;
    await updateRefuel(editingRefuel.id, v, isFull, c);
    setEditingRefuel(null);
  };

  // Sem ScrollView proprio: a rota ja rola dentro de <ScreenScroll>.
  return (
    <View style={styles.wrap}>
      <Text style={styles.h2}>Abastecimentos</Text>
      {refuels.length === 0 ? <Text style={styles.dim}>Nada registrado.</Text> : null}
      {refuels.map((r) => (
        <Card key={r.id}>
          {editingRefuel?.id === r.id ? (
            <View style={styles.editBox}>
              <TextField
                value={liters}
                onChangeText={setLiters}
                accessibilityLabel="Litros do abastecimento"
                placeholder="Litros"
              />
              <TextField
                value={cost}
                onChangeText={setCost}
                accessibilityLabel="Valor pago em reais"
                placeholder="Valor pago (R$) — opcional"
              />
              <View style={styles.row}>
                <Text style={styles.text}>Cheio</Text>
                <Switch value={isFull} onValueChange={setIsFull} accessibilityLabel="Tanque cheio" />
              </View>
              <View style={styles.row}>
                <Button label="Salvar" onPress={() => void save()} compact />
                <Button
                  label="Cancelar"
                  onPress={() => setEditingRefuel(null)}
                  variant="ghost"
                  compact
                />
              </View>
            </View>
          ) : (
            <View>
              <Text style={styles.text}>
                {fmtLiters(r.liters)} {r.isFull ? '(tanque cheio)' : '(parcial)'}
                {r.totalCost != null && Number.isFinite(r.totalCost) && r.liters > 0
                  ? ` · ${fmtBRL(r.totalCost)} (${fmtPricePerLiter(r.totalCost / r.liters)})`
                  : ''}
              </Text>
              <Text style={styles.dim}>
                {formatDateTime(r.createdAt)} — {fmtOdometer(r.odometerMeters ?? 0)}
              </Text>
              <View style={styles.row}>
                <Button label="Editar" onPress={() => startEdit(r)} variant="ghost" compact />
                <Button
                  label="Excluir"
                  onPress={() => void removeRecord('refuels', r.id)}
                  variant="danger"
                  compact
                />
              </View>
            </View>
          )}
        </Card>
      ))}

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

      <Text style={styles.h2}>Trechos percorridos</Text>
      <TripsList />
    </View>
  );
}

function TripsList() {
  const [trips, setTrips] = useState<TripSummary[]>([]);

  useEffect(() => {
    void TanqueTracking.getTrips(50).then(setTrips);
  }, []);

  if (trips.length === 0) return <Text style={styles.dim}>Nenhum trecho.</Text>;

  return (
    <>
      {trips.map((t) => (
        <Card key={t.id}>
          <Text style={styles.text}>{fmtKm(t.distanceMeters / 1000)}</Text>
          <Text style={styles.dim}>
            {formatDateTime(t.startedAt)} · {t.source === 'fused' ? 'GPS' : 'LocationManager'}
          </Text>
          <Text style={styles.dim}>
            {t.acceptedPoints} aceitos / {t.rejectedPoints} rejeitados
          </Text>
        </Card>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md, paddingBottom: spacing.lg },
  h2: { color: color.text, fontSize: 15, fontWeight: '700', marginTop: spacing.sm },
  text: { color: color.textBody, fontSize: 14 },
  dim: { color: color.textMuted, fontSize: 12 },
  editBox: { gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, flexWrap: 'wrap' },
});