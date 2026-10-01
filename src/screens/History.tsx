import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import TanqueTracking from '../../modules/tanque-tracking';
import type { TripSummary } from '../../modules/tanque-tracking';
import { fmtKm, fmtLiters, fmtOdometer, formatDateTime, parseDecimal } from '../fuel/format';
import { useFuel } from '../fuel/FuelContext';
import type { Refuel, TankAdjustment } from '../fuel/types';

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
  const [isFull, setIsFull] = useState(true);

  const startEdit = (r: Refuel) => {
    setEditingRefuel(r);
    setLiters(String(r.liters).replace('.', ','));
    setIsFull(r.isFull);
  };

  const save = async () => {
    if (!editingRefuel) return;
    const v = parseDecimal(liters);
    if (!(v > 0)) return;
    await updateRefuel(editingRefuel.id, v, isFull);
    setEditingRefuel(null);
  };

  // Sem ScrollView proprio: a rota ja rola dentro de <ScreenScroll>.
  return (
    <View style={styles.wrap}>
      <Text style={styles.h2}>Abastecimentos</Text>
      {refuels.length === 0 ? <Text style={styles.dim}>Nada registrado.</Text> : null}
      {refuels.map((r) => (
        <View key={r.id} style={styles.card}>
          {editingRefuel?.id === r.id ? (
            <View style={styles.editBox}>
              <TextInput
                style={styles.input}
                value={liters}
                onChangeText={setLiters}
                keyboardType="decimal-pad"
                placeholderTextColor="#6b7280"
              />
              <View style={styles.row}>
                <Text style={styles.text}>Cheio</Text>
                <Switch value={isFull} onValueChange={setIsFull} />
              </View>
              <View style={styles.row}>
                <Pressable style={styles.btn} onPress={() => void save()}>
                  <Text style={styles.btnText}>Salvar</Text>
                </Pressable>
                <Pressable style={styles.btnGhost} onPress={() => setEditingRefuel(null)}>
                  <Text style={styles.text}>Cancelar</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <View>
              <Text style={styles.text}>
                {fmtLiters(r.liters)} {r.isFull ? '(tanque cheio)' : '(parcial)'}
              </Text>
              <Text style={styles.dim}>
                {formatDateTime(r.createdAt)} — {fmtOdometer(r.odometerMeters ?? 0)}
              </Text>
              <View style={styles.row}>
                <Pressable style={styles.btnSmall} onPress={() => startEdit(r)}>
                  <Text style={styles.btnText}>Editar</Text>
                </Pressable>
                <Pressable
                  style={styles.btnSmallDanger}
                  onPress={() => void removeRecord('refuels', r.id)}
                >
                  <Text style={styles.btnText}>Excluir</Text>
                </Pressable>
              </View>
            </View>
          )}
        </View>
      ))}

      <Text style={styles.h2}>Correcoes de nivel</Text>
      {adjustments.length === 0 ? <Text style={styles.dim}>Nenhuma correcao.</Text> : null}
      {adjustments.map((a: TankAdjustment) => (
        <View key={a.id} style={styles.card}>
          <Text style={styles.text}>Nivel definido em {fmtLiters(a.litersSet)}</Text>
          <Text style={styles.dim}>
            {formatDateTime(a.createdAt)} — {fmtOdometer(a.odometerMeters ?? 0)}
          </Text>
          <Pressable
            style={styles.btnSmallDanger}
            onPress={() => void removeRecord('tank_adjustments', a.id)}
          >
            <Text style={styles.btnText}>Excluir</Text>
          </Pressable>
        </View>
      ))}

      <Text style={styles.h2}>Distancias manuais</Text>
      {manualDistances.length === 0 ? (
        <Text style={styles.dim}>Nenhuma entrada manual.</Text>
      ) : (
        manualDistances.map((d) => (
          <View key={d.id} style={styles.card}>
            <Text style={styles.text}>+{fmtKm(d.meters / 1000)}</Text>
            <Text style={styles.dim}>
              {formatDateTime(d.createdAt)} — {fmtOdometer(d.odometerMeters ?? 0)}
            </Text>
            <Pressable
              style={styles.btnSmallDanger}
              onPress={() => void removeRecord('manual_distances', d.id)}
            >
              <Text style={styles.btnText}>Excluir</Text>
            </Pressable>
          </View>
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
        <View key={t.id} style={styles.card}>
          <Text style={styles.text}>{fmtKm(t.distanceMeters / 1000)}</Text>
          <Text style={styles.dim}>
            {formatDateTime(t.startedAt)} · {t.source === 'fused' ? 'GPS' : 'LocationManager'}
          </Text>
        </View>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10, paddingBottom: 24 },
  h2: { color: '#f5f7fa', fontSize: 15, fontWeight: '700', marginTop: 8 },
  card: {
    backgroundColor: '#181b22',
    borderRadius: 12,
    padding: 12,
    gap: 4,
  },
  editBox: { gap: 10 },
  text: { color: '#e5e7eb', fontSize: 14 },
  dim: { color: '#8b93a1', fontSize: 12 },
  input: {
    backgroundColor: '#0f1115',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#2a2f3a',
    color: '#f5f7fa',
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  btn: { backgroundColor: '#2563eb', borderRadius: 8, paddingVertical: 8, paddingHorizontal: 16 },
  btnSmall: {
    backgroundColor: '#1f2937',
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 12,
    marginTop: 6,
    marginRight: 8,
  },
  btnSmallDanger: {
    backgroundColor: '#7f1d1d',
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 12,
    marginTop: 6,
  },
  btnGhost: { borderWidth: 1, borderColor: '#374151', borderRadius: 8, paddingVertical: 8, paddingHorizontal: 16 },
  btnText: { color: '#fff', fontWeight: '600', fontSize: 13 },
});
