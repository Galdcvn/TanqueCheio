import { useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';

import { useFuel } from '../fuel/FuelContext';
import {
  fmtBRL,
  fmtLiters,
  fmtOdometer,
  fmtPricePerLiter,
  formatDateTime,
  parseDecimal,
} from '../fuel/format';
import type { Refuel } from '../fuel/types';
import { color, spacing } from '../theme';
import { Button } from './ui/Button';
import { Card } from './ui/Card';
import { TextField } from './ui/TextField';

/**
 * Lista de abastecimentos com edição e exclusão.
 *
 * Fica separada da tela porque o mesmo histórico aparece em dois lugares:
 * logo abaixo do formulário em Abastecimento e na tela Histórico.
 */
export function RefuelHistory({ title = 'Abastecimentos' }: { title?: string | null }) {
  const { refuels, updateRefuel, removeRecord } = useFuel();
  const [editingRefuel, setEditingRefuel] = useState<Refuel | null>(null);
  const [liters, setLiters] = useState('');
  const [cost, setCost] = useState('');
  const [isFull, setIsFull] = useState(true);

  const startEdit = (r: Refuel) => {
    setEditingRefuel(r);
    setLiters(String(r.liters).replace('.', ','));
    setCost(
      r.totalCost != null && Number.isFinite(r.totalCost)
        ? String(r.totalCost).replace('.', ',')
        : ''
    );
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

  return (
    <View style={styles.wrap}>
      {title ? <Text style={styles.h2}>{title}</Text> : null}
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
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md },
  h2: { color: color.text, fontSize: 15, fontWeight: '700', marginTop: spacing.sm },
  text: { color: color.textBody, fontSize: 14 },
  dim: { color: color.textMuted, fontSize: 12 },
  editBox: { gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, flexWrap: 'wrap' },
});
