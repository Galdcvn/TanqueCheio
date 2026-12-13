import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { useFuel } from '../fuel/FuelContext';
import { parseDecimal } from '../fuel/format';
import type { Vehicle, VehicleType } from '../fuel/types';
import { color, radius, spacing } from '../theme';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Sheet } from '../components/ui/Sheet';
import { TextField } from '../components/ui/TextField';

const num = (value: number): string => String(value).replace('.', ',');

type VehicleForm = {
  name: string;
  capacity: string;
  consumption: string;
  reserve: string;
};

const EMPTY_FORM: VehicleForm = { name: '', capacity: '', consumption: '', reserve: '' };

export default function Veiculos() {
  const {
    vehicles,
    activeVehicle,
    setActiveVehicle,
    createVehicle,
    updateVehicle,
    removeVehicle,
    reload,
    loading,
  } = useFuel();

  const [newVehicle, setNewVehicle] = useState<{ name: string; type: VehicleType }>({
    name: '',
    type: 'moto',
  });
  const [editingVehicle, setEditingVehicle] = useState<Vehicle | null>(null);
  const [form, setForm] = useState<VehicleForm>(EMPTY_FORM);

  useEffect(() => {
    void reload();
  }, [reload]);

  const openEdit = (v: Vehicle) => {
    setEditingVehicle(v);
    setForm({
      name: v.name,
      capacity: num(v.tankCapacityLiters),
      consumption: num(v.initialKmPerLiter),
      reserve: num(v.reserveThresholdLiters),
    });
  };

  const closeEdit = () => {
    setEditingVehicle(null);
    setForm(EMPTY_FORM);
  };

  const handleCreate = async () => {
    const name = newVehicle.name.trim();
    if (!name) {
      Alert.alert('Erro', 'Informe o nome do veículo.');
      return;
    }

    const isCar = newVehicle.type === 'carro';
    await createVehicle({
      name,
      type: newVehicle.type,
      tankCapacityLiters: isCar ? 50 : 11.6,
      initialKmPerLiter: isCar ? 11 : 31,
      reserveThresholdLiters: isCar ? 5 : 1.5,
      consumptionOverrideKmPerLiter: null,
      calibrationWindow: activeVehicle?.calibrationWindow ?? 5,
      minCalibrationDistanceKm: activeVehicle?.minCalibrationDistanceKm ?? 50,
      odometerInitialMeters: 0,
      isDefault: vehicles.length === 0,
    });
    setNewVehicle({ name: '', type: 'moto' });
    Alert.alert('Veículo adicionado', `"${name}" foi criado com valores padrão.`);
  };

  const handleSaveEdit = async () => {
    if (!editingVehicle) return;

    const name = form.name.trim();
    const capacity = parseDecimal(form.capacity);
    const consumption = parseDecimal(form.consumption);
    const reserve = parseDecimal(form.reserve);

    if (!name) {
      Alert.alert('Erro', 'Informe o nome do veículo.');
      return;
    }
    if (
      !Number.isFinite(capacity) ||
      !Number.isFinite(consumption) ||
      !Number.isFinite(reserve) ||
      capacity <= 0 ||
      consumption <= 0 ||
      reserve <= 0
    ) {
      Alert.alert('Erro', 'Capacidade, consumo e reserva precisam ser maiores que zero.');
      return;
    }

    await updateVehicle({
      ...editingVehicle,
      name,
      tankCapacityLiters: capacity,
      initialKmPerLiter: consumption,
      reserveThresholdLiters: reserve,
    });
    closeEdit();
    Alert.alert('Configurações salvas', 'Os números do veículo foram atualizados.');
  };

  const handleDelete = (v: Vehicle) => {
    Alert.alert(
      'Excluir veículo',
      `Excluir "${v.name}"? Os registros (abastecimentos, distâncias) ficam no banco, mas não aparecerão na seleção atual.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Excluir',
          style: 'destructive',
          onPress: async () => {
            await removeVehicle(v.id);
            Alert.alert('Excluído', 'Veículo removido.');
          },
        },
      ]
    );
  };

  if (loading) {
    return (
      <View style={styles.wrap}>
        <ActivityIndicator size="large" />
        <Text style={styles.textBody}>Carregando veículos...</Text>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <Card title="Veículos">
        <Text style={styles.textBody}>
          Selecione o veículo ativo. Rastreamento, odômetro e cálculos usam o veículo ativo.
        </Text>

        {vehicles.length === 0 ? (
          <Text style={styles.hint}>Nenhum veículo cadastrado ainda. Adicione o primeiro abaixo.</Text>
        ) : null}

        {vehicles.map((v) => {
          const selected = activeVehicle?.id === v.id;
          return (
            <View
              key={v.id}
              style={[styles.vehicleRow, selected && styles.vehicleRowSelected]}
            >
              <View style={styles.vehicleInfo}>
                <Text style={styles.vehicleName}>
                  {selected ? '● ' : '○ '}
                  {v.name}
                </Text>
                <Text style={styles.vehicleType}>
                  {String(v.type)} • {num(v.tankCapacityLiters)} L • {num(v.initialKmPerLiter)}{' '}
                  km/L
                </Text>
              </View>

              <View style={styles.actions}>
                {selected ? (
                  <Text style={styles.activeTag}>Ativo</Text>
                ) : (
                  <Button
                    label="Selecionar"
                    variant="ghost"
                    compact
                    onPress={() => void setActiveVehicle(v.id)}
                    accessibilityLabel={`Selecionar ${v.name}`}
                  />
                )}
                <Button
                  label="Editar veículo"
                  compact
                  onPress={() => openEdit(v)}
                  accessibilityLabel={`Editar veículo ${v.name}`}
                />
                {!v.isDefault ? (
                  <Button
                    label="Excluir"
                    variant="ghost"
                    compact
                    onPress={() => handleDelete(v)}
                    accessibilityLabel={`Excluir veículo ${v.name}`}
                  />
                ) : null}
              </View>
            </View>
          );
        })}

        <View style={styles.block}>
          <Text style={styles.blockTitle}>Adicionar veículo</Text>
          <Text style={styles.label}>Tipo</Text>
          <View style={styles.chipRow}>
            {(['moto', 'carro', 'outro'] as const).map((type) => {
              const selected = newVehicle.type === type;
              return (
                <Pressable
                  key={type}
                  style={[styles.chip, selected && styles.chipSelected]}
                  onPress={() => setNewVehicle({ ...newVehicle, type })}
                  accessibilityRole="button"
                  accessibilityLabel={`Tipo ${type}`}
                  accessibilityState={{ selected }}
                >
                  <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                    {type}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <TextField
            value={newVehicle.name}
            onChangeText={(name) => setNewVehicle({ ...newVehicle, name })}
            accessibilityLabel="Nome do veículo"
            placeholder="Nome ou apelido (ex.: CG 160)"
            keyboardType="default"
          />
          <Button label="Adicionar veículo" onPress={() => void handleCreate()} variant="ghost" />
        </View>
      </Card>

      <Sheet
        visible={editingVehicle != null}
        title="Configurações do veículo"
        onClose={closeEdit}
      >
        <TextField
          label="Nome do veículo"
          value={form.name}
          onChangeText={(name) => setForm((prev) => ({ ...prev, name }))}
          accessibilityLabel="Nome do veículo"
          keyboardType="default"
        />
        <TextField
          label="Capacidade do tanque (litros)"
          value={form.capacity}
          onChangeText={(capacity) => setForm((prev) => ({ ...prev, capacity }))}
          align="right"
          accessibilityLabel="Capacidade do tanque em litros"
        />
        <TextField
          label="Consumo médio (km/l)"
          value={form.consumption}
          onChangeText={(consumption) => setForm((prev) => ({ ...prev, consumption }))}
          align="right"
          accessibilityLabel="Consumo médio em quilômetros por litro"
        />
        <TextField
          label="Limite de reserva (litros)"
          value={form.reserve}
          onChangeText={(reserve) => setForm((prev) => ({ ...prev, reserve }))}
          align="right"
          accessibilityLabel="Limite de reserva em litros"
        />
        <Button label="Salvar configurações" onPress={() => void handleSaveEdit()} />
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md },
  textBody: { color: color.textMuted, fontSize: 12, lineHeight: 17 },
  hint: { color: color.textMuted, fontSize: 12 },
  vehicleRow: {
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.border,
  },
  vehicleRowSelected: {
    backgroundColor: color.surfaceAlt,
    borderRadius: radius.md,
    paddingHorizontal: spacing.sm,
  },
  vehicleInfo: { gap: 2 },
  vehicleName: { color: color.text, fontSize: 15, fontWeight: '700' },
  vehicleType: { color: color.textMuted, fontSize: 12 },
  activeTag: { color: color.good, fontSize: 12, fontWeight: '700' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  block: {
    gap: spacing.sm,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.border,
  },
  blockTitle: { color: color.text, fontSize: 14, fontWeight: '700' },
  label: { color: color.textMuted, fontSize: 12 },
  chipRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: color.border,
    backgroundColor: color.surfaceAlt,
  },
  chipSelected: { borderColor: color.accent, backgroundColor: color.accentSoft },
  chipText: { color: color.textMuted, fontSize: 12, fontWeight: '700' },
  chipTextSelected: { color: color.text },
});
