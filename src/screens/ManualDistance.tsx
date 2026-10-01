import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { useFuel } from '../fuel/FuelContext';
import { fmtKm, parseDecimal } from '../fuel/format';
import type { ManualDistance } from '../fuel/types';

/**
 * Entrada manual de distância: o fallback para quando o GPS não funciona.
 *
 * O usuário só informa quantos km rodou. O app aplica o rendimento vigente e
 * acerta o combustível sozinho — não é preciso saber km/l nem mexer no
 * consumo.
 */
export default function ManualDistancePanel() {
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

  return (
    <View style={styles.panel}>
      <Text style={styles.title}>GPS não funcionou?</Text>
      <Text style={styles.text}>
        Informe quantos km você rodou desde a última vez que atualizou. O app
        calcula o gasto com o rendimento atual e acerta o combustível.
      </Text>

      <View style={styles.breakdown}>
        <Text style={styles.dim}>GPS: {fmtKm(gpsOdometerMeters / 1000)}</Text>
        <Text style={styles.dim}>Manual: {fmtKm(manualTotalMeters / 1000)}</Text>
      </View>

      <TextInput
        style={styles.input}
        value={km}
        onChangeText={setKm}
        placeholder="km rodados (ex.: 180)"
        placeholderTextColor="#6b7280"
        keyboardType="decimal-pad"
      />

      {preview != null && preview > 0 ? (
        <Text style={styles.hint}>
          Isso vai descontar ~{preview.toFixed(2).replace('.', ',')} L
          ({String(consumo.toFixed(1)).replace('.', ',')} km/l).
        </Text>
      ) : null}

      <Pressable style={styles.primary} onPress={submit}>
        <Text style={styles.primaryText}>Adicionar distancia</Text>
      </Pressable>

      {manualDistances.length > 0 ? (
        <View style={styles.list}>
          <Text style={styles.listTitle}>Entradas manuais</Text>
          {manualDistances.slice(0, 20).map((d) => (
            <View key={d.id} style={styles.row}>
              {editing?.id === d.id ? (
                <View style={styles.editBox}>
                  <TextInput
                    style={styles.input}
                    value={editKm}
                    onChangeText={setEditKm}
                    keyboardType="decimal-pad"
                    placeholderTextColor="#6b7280"
                  />
                  <View style={styles.actions}>
                    <Pressable style={styles.smallPrimary} onPress={submitEdit}>
                      <Text style={styles.primaryText}>Salvar</Text>
                    </Pressable>
                    <Pressable style={styles.smallGhost} onPress={() => setEditing(null)}>
                      <Text style={styles.ghostText}>Cancelar</Text>
                    </Pressable>
                  </View>
                </View>
              ) : (
                <View style={styles.rowLine}>
                  <View style={styles.rowText}>
                    <Text style={styles.text}>
                      +{fmtKm(d.meters / 1000)}
                    </Text>
                    <Text style={styles.dim}>
                      {new Date(d.createdAt).toLocaleDateString('pt-BR')}
                    </Text>
                  </View>
                  <View style={styles.actions}>
                    <Pressable
                      style={styles.smallGhost}
                      onPress={() => {
                        setEditing(d);
                        setEditKm(String(d.meters / 1000).replace('.', ','));
                      }}
                    >
                      <Text style={styles.ghostText}>Editar</Text>
                    </Pressable>
                    <Pressable
                      style={styles.smallDanger}
                      onPress={() => void removeRecord('manual_distances', d.id)}
                    >
                      <Text style={styles.primaryText}>Excluir</Text>
                    </Pressable>
                  </View>
                </View>
              )}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { backgroundColor: '#181b22', borderRadius: 14, padding: 16, gap: 10 },
  title: { color: '#f5f7fa', fontSize: 16, fontWeight: '700' },
  text: { color: '#e5e7eb', fontSize: 14, lineHeight: 20 },
  dim: { color: '#8b93a1', fontSize: 12 },
  hint: { color: '#93c5fd', fontSize: 12, lineHeight: 17 },
  breakdown: { flexDirection: 'row', gap: 16 },
  input: {
    backgroundColor: '#0f1115',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#2a2f3a',
    color: '#f5f7fa',
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  primary: { backgroundColor: '#2563eb', borderRadius: 10, paddingVertical: 13, alignItems: 'center' },
  primaryText: { color: '#fff', fontWeight: '700' },
  ghostText: { color: '#d1d5db', fontWeight: '600', fontSize: 13 },
  smallPrimary: { backgroundColor: '#2563eb', borderRadius: 8, paddingVertical: 7, paddingHorizontal: 14 },
  smallGhost: { borderWidth: 1, borderColor: '#374151', borderRadius: 8, paddingVertical: 7, paddingHorizontal: 14 },
  smallDanger: { backgroundColor: '#7f1d1d', borderRadius: 8, paddingVertical: 7, paddingHorizontal: 14 },
  list: { gap: 8, marginTop: 6 },
  listTitle: { color: '#f5f7fa', fontSize: 14, fontWeight: '700' },
  row: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#2a2f3a', paddingTop: 8 },
  rowLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rowText: { gap: 2 },
  actions: { flexDirection: 'row', gap: 8 },
  editBox: { gap: 8 },
});
