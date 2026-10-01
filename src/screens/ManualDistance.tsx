import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useFuel } from '../fuel/FuelContext';
import { fmtKm, parseDecimal } from '../fuel/format';
import type { ManualDistance } from '../fuel/types';
import { color, spacing } from '../theme';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { TextField } from '../components/ui/TextField';

/**
 * Entrada manual de distância: o fallback para quando o GPS não funciona.
 *
 * O usuário só informa quantos km rodou. O app aplica o rendimento vigente e
 * acerta o combustível sozinho — não é preciso saber km/l nem mexer no
 * consumo.
 */
export default function ManualDistancePanel({ embedded = false }: { embedded?: boolean }) {
  const {
    dashboard,
    gpsOdometerMeters,
    manualTotalMeters,
    manualDistances,
    addManualDistance,
    updateManualDistance,
    removeRecord,
  } = useFuel();

  const [km, setKm] = useState('');
  const [editing, setEditing] = useState<ManualDistance | null>(null);
  const [editKm, setEditKm] = useState('');

  const submit = () => {
    const v = parseDecimal(km);
    if (!Number.isFinite(v) || v <= 0) return;
    setKm('');
    void addManualDistance(v);
  };

  const submitEdit = () => {
    if (!editing) return;
    const v = parseDecimal(editKm);
    if (!Number.isFinite(v) || v < 0) return;
    setEditing(null);
    void updateManualDistance(editing.id, v);
  };

  const consumo = dashboard.consumptionKmPerLiter;
  const preview = Number.isFinite(parseDecimal(km)) ? parseDecimal(km) / (consumo || 1) : null;

  const body = (
    <>
      <Text style={styles.text}>
        Informe quantos km você rodou desde a última vez que atualizou. O app
        calcula o gasto com o rendimento atual e acerta o combustível.
      </Text>

      <View style={styles.breakdown}>
        <Text style={styles.dim}>GPS: {fmtKm(gpsOdometerMeters / 1000)}</Text>
        <Text style={styles.dim}>Manual: {fmtKm(manualTotalMeters / 1000)}</Text>
      </View>

      <TextField
        value={km}
        onChangeText={setKm}
        placeholder="km rodados (ex.: 180)"
        accessibilityLabel="Quilômetros rodados"
        testID="manual-km"
      />

      {preview != null && preview > 0 ? (
        <Text style={styles.hint}>
          Isso vai descontar ~{preview.toFixed(2).replace('.', ',')} L
          ({String(consumo.toFixed(1)).replace('.', ',')} km/l).
        </Text>
      ) : null}

      <Button label="Adicionar distância" onPress={submit} testID="manual-submit" />

      {manualDistances.length > 0 ? (
        <View style={styles.list}>
          <Text style={styles.listTitle}>Entradas manuais</Text>
          {manualDistances.slice(0, 20).map((d) => (
            <View key={d.id} style={styles.row}>
              {editing?.id === d.id ? (
                <View style={styles.editBox}>
                  <TextField
                    value={editKm}
                    onChangeText={setEditKm}
                    accessibilityLabel="Quilômetros editados"
                  />
                  <View style={styles.actions}>
                    <Button label="Salvar" onPress={submitEdit} compact />
                    <Button
                      label="Cancelar"
                      onPress={() => setEditing(null)}
                      variant="ghost"
                      compact
                    />
                  </View>
                </View>
              ) : (
                <View style={styles.rowLine}>
                  <View style={styles.rowText}>
                    <Text style={styles.text}>+{fmtKm(d.meters / 1000)}</Text>
                    <Text style={styles.dim}>
                      {new Date(d.createdAt).toLocaleDateString('pt-BR')}
                    </Text>
                  </View>
                  <View style={styles.actions}>
                    <Button
                      label="Editar"
                      onPress={() => {
                        setEditing(d);
                        setEditKm(String(d.meters / 1000).replace('.', ','));
                      }}
                      variant="ghost"
                      compact
                    />
                    <Button
                      label="Excluir"
                      onPress={() => void removeRecord('manual_distances', d.id)}
                      variant="danger"
                      compact
                    />
                  </View>
                </View>
              )}
            </View>
          ))}
        </View>
      ) : null}
    </>
  );

  if (embedded) return <View style={styles.embedded}>{body}</View>;

  return (
    <Card title="GPS não funcionou?">{body}</Card>
  );
}

const styles = StyleSheet.create({
  text: { color: color.textBody, fontSize: 14, lineHeight: 20 },
  dim: { color: color.textMuted, fontSize: 12 },
  hint: { color: color.info, fontSize: 12, lineHeight: 17 },
  breakdown: { flexDirection: 'row', gap: spacing.lg },
  list: { gap: spacing.sm, marginTop: spacing.sm },
  listTitle: { color: color.text, fontSize: 14, fontWeight: '700' },
  row: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.border, paddingTop: spacing.sm },
  rowLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rowText: { gap: 2 },
  actions: { flexDirection: 'row', gap: spacing.sm },
  editBox: { gap: spacing.sm },
  embedded: { gap: spacing.md },
});