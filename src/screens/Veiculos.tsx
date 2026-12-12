import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import TanqueTracking from '../../modules/tanque-tracking';
import { useFuel } from '../fuel/FuelContext';
import { color, radius, spacing } from '../theme';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { TextField } from '../components/ui/TextField';
import { useNavigation } from '@react-navigation/native';

type VehicleType = 'moto' | 'carro' | 'outro';

export default function VeiculosScreen() {
  const { vehicles, activeVehicle, setActiveVehicle, createVehicle, updateVehicle, removeVehicle, reload, loading } = useFuel();
  const navigation = useNavigation();

  const [editing, setEditing] = useState<'create' | 'edit' | null>(null);
  const [newVehicle, setNewVehicle] = useState<{
    name: string;
    type: VehicleType;
  }>({ name: '', type: 'moto' });

  const [toEdit, setToEdit] = useState<'name' | 'type'>('name');
  const [editName, setEditName] = useState('');

  useEffect(() => {
    void reload();
  }, []);

  const handleCreate = async () => {
    if (!newVehicle.name.trim()) {
      Alert.alert('Erro', 'Informe o nome do veículo.');
      return;
    }
    const type = newVehicle.type as VehicleType;
    const row = await createVehicle({
      name: newVehicle.name,
      type,
      tankCapacityLiters: type === 'carro' ? 50 : 11.6,
      initialKmPerLiter: type === 'carro' ? 11 : 31,
      reserveThresholdLiters: type === 'carro' ? 5 : 1.5,
      consumptionOverrideKmPerLiter: null,
      calibrationWindow: 5,
      minCalibrationDistanceKm: 50,
      odometerInitialMeters: 0,
      isDefault: vehicles.length === 0,
    });
    setNewVehicle({ name: '', type: 'moto' });
    Alert.alert('Sucesso', `Veículo "${row.name}" criado com padrão.`);
  };

  const handleEdit = async (v: any) => {
    setToEdit('name');
    setEditName(v.name);
    setEditing('edit');
  };

  if (loading) {
    return (
      <View style={styles.wrap}>
        <ActivityIndicator size="large" />
        <Text style={styles.textBody}>Carregando veículos...</Text>
      </View>
    );
  }

  const handleSaveEdit = async () => {
    if (!editName.trim()) return;
    const v = vehicles.find((v) => v.id === editing?.toString());
    if (!v) return;
    await updateVehicle({
      id: v.id,
      name: editName,
      type: v.type,
      tankCapacityLiters: v.tankCapacityLiters,
      initialKmPerLiter: v.initialKmPerLiter,
      reserveThresholdLiters: v.reserveThresholdLiters,
      consumptionOverrideKmPerLiter: v.consumptionOverrideKmPerLiter,
      calibrationWindow: v.calibrationWindow,
      minCalibrationDistanceKm: v.minCalibrationDistanceKm,
      odometerInitialMeters: v.odometerInitialMeters,
      isDefault: v.isDefault,
    });
    setEditing(null);
    setEditName('');
    await reload();
    Alert.alert('Atualizado', 'Nome do veículo alterado.');
  };

  const handleDelete = async (id: string, name: string) => {
    Alert.alert(
      'Excluir veículo',
      `Excluir "${name}"? Os registros (abastecimentos, distâncias) ficam no banco, mas não aparecerão na seleção atual.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Excluir',
          style: 'destructive',
          onPress: async () => {
            await removeVehicle(id);
            await reload();
            Alert.alert('Excluído', 'Veículo removido.');
          },
        },
      ]
    );
  };

  if (vehicles.length === 0 && !editing) {
    return (
      <View style={styles.wrap}>
        <Text style={styles.emptyText}>Nenhum veículo cadastrado.</Text>
        <Text style={styles.hint}>Crie um veículo no ecrã de onboarding ou em Configurações.</Text>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <Card title="Meus veículos">
        <Text style={styles.textBody}>
          Gerencie seus veículos. O rastreamento, odômetro e cálculos de consumo usam o veículo ativo.
        </Text>
        {vehicles.map((v) => {
          const selected = activeVehicle?.id === v.id;
          return (
            <Pressable
              key={v.id}
              style={[styles.vehicleRow, selected && styles.vehicleRowSelected]}
              onPress={() => {
                void setActiveVehicle(v.id);
                navigation.goBack();
              }}
              accessibilityRole="button"
              accessibilityLabel={`Selecionar ${v.name}`}
              disabled={editing !== null}
            >
              <View style={styles.vehicleInfo}>
                <Text style={styles.vehicleName}>{selected ? '● ' : '○ '}{v.name}</Text>
                <Text style={styles.vehicleType}>
                  {String(v.type)} • {v.tankCapacityLiters} L • {v.initialKmPerLiter} km/L
                </Text>
              </View>
              {selected ? null : (
                <Button
                  label="Selecionar"
                  variant="ghost"
                  compact
                  onPress={() => void setActiveVehicle(v.id)}
                />
              )}
              {v.isDefault ? (
                <Text style={styles.hint}>✓ Padrão</Text>
              ) : (
                <Button
                  label="Definir padrão"
                  variant="ghost"
                  compact
                  onPress={() => {
                    void updateVehicle({
                      ...v,
                      isDefault: true,
                    });
                    void setActiveVehicle(v.id);
                  }}
                />
              )}
              {v.isDefault ? null : (
                <Button
                  label="Excluir"
                  variant="ghost"
                  compact
                  onPress={() => handleDelete(v.id, v.name)}
                />
              )}
            </Pressable>
          );
        })}

        {editing ? (
          <View style={styles.editContainer}>
            <Text style={styles.textBody}>Renomear veículo</Text>
            <TextField
              value={editName}
              onChangeText={setEditName}
              accessibilityLabel="Nome do veículo"
              keyboardType="default"
            />
            <View style={styles.row}>
              <Button label="Salvar" variant="primary" onPress={handleSaveEdit} />
              <Button label="Cancelar" variant="ghost" onPress={() => setEditing(null)} />
            </View>
          </View>
        ) : null}

        <Card title="Adicionar novo veículo">
          <Text style={styles.textBody}>Tipo</Text>
          <View style={styles.chipRow}>
            {['moto', 'carro', 'outro'] .map((t) => {
              const type = t as VehicleType;
              return (
                <Pressable
                  key={t}
                  style={[styles.chip, newVehicle.type === type && styles.chipSelected]}
                  onPress={() => setNewVehicle({ ...newVehicle, type })}
                >
                  <Text style={[styles.chipText, newVehicle.type === type && styles.chipTextSelected]}>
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
            placeholder="Ex.: Minha moto CG 160"
            keyboardType="default"
          />
          <Button label="Criar veículo" onPress={handleCreate} variant="primary" />
        </Card>
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md },
  emptyText: { color: color.textMuted, fontSize: 14 },
  hint: { color: color.textMuted, fontSize: 12 },
  textBody: { color: color.textMuted, fontSize: 12, lineHeight: 17 },
  vehicleRow: { gap: spacing.xs, paddingVertical: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.border },
  vehicleRowSelected: { backgroundColor: color.surfaceAlt, borderRadius: radius.md, paddingHorizontal: spacing.sm },
  vehicleInfo: { flex: 1 },
  vehicleName: { color: color.text, fontSize: 14, fontWeight: '700' },
  vehicleType: { color: color.textMuted, fontSize: 12 },
  chip: { paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: 999, borderWidth: 1, borderColor: color.border, backgroundColor: color.surfaceAlt },
  chipSelected: { borderColor: color.accent, backgroundColor: '#1e2f4a' },
  chipText: { color: color.textMuted, fontSize: 12, fontWeight: '700' },
  chipTextSelected: { color: color.text },
  chipRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
  editContainer: { gap: spacing.md, padding: spacing.md },
  row: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center', marginTop: spacing.md },
});
