import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import TanqueTracking from '../../modules/tanque-tracking';
import { useFuel } from '../fuel/FuelContext';
import { parseDecimal } from '../fuel/format';
import type { Vehicle } from '../fuel/types';
import { color, radius, spacing } from '../theme';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { TextField } from '../components/ui/TextField';

/**
 * RF7: calibracao. "Tanque cheio" e o unico evento que recalcula o consumo
 * (km/l real = km do trecho / litros repostos), com media movel dos ultimos
 * trechos validos.
 */
export default function Calibrate() {
  const { state, dashboard, addRefuel, settings, setConsumptionOverride, vehicles, activeVehicle, setActiveVehicle, createVehicle, updateVehicle, removeVehicle, reload } = useFuel();
  const [liters, setLiters] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [calibFactor, setCalibFactor] = useState('1,0');

  useEffect(() => {
    void (async () => {
      try {
        const v = await TanqueTracking.getSetting('gps_calibration_factor');
        if (v) setCalibFactor(v.replace('.', ','));
      } catch {
        // ignore
      }
    })();
  }, []);

  const km = dashboard.distanceSinceReferenceKm;
  const lastCalib = state.calibrated[0] ?? null;
  const priorKmPerLiter = lastCalib ?? settings.initialKmPerLiter;

  const submit = () => {
    const v = parseDecimal(liters);
    if (!(v > 0)) {
      setError('Informe quantos litros entraram.');
      return;
    }
    setError(null);
    setLiters('');
    void addRefuel(v, true).then(() => {
      router.replace('/');
    });
  };

  const suggest = km > 0 && v0(liters) > 0 ? km / v0(liters) : null;

  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState<'moto' | 'carro' | 'outro'>('moto');

  const saveNewVehicle = async () => {
    const name = newName.trim() || (newType === 'moto' ? 'Minha moto' : newType === 'carro' ? 'Meu carro' : 'Meu veículo');
    await createVehicle({
      name,
      type: newType,
      tankCapacityLiters: newType === 'carro' ? 50 : 11.6,
      initialKmPerLiter: newType === 'carro' ? 11 : 31,
      reserveThresholdLiters: newType === 'carro' ? 5 : 1.5,
      consumptionOverrideKmPerLiter: null,
      calibrationWindow: 5,
      minCalibrationDistanceKm: 50,
      odometerInitialMeters: 0,
      isDefault: vehicles.length === 0,
    });
    setNewName('');
    await reload();
  };

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');

  const onRename = (v: Vehicle) => {
    setEditingId(v.id);
    setEditingName(v.name);
  };

  const saveRename = async (v: Vehicle) => {
    const name = editingName.trim();
    if (!name) return;
    await updateVehicle({ ...v, name });
    setEditingId(null);
    setEditingName('');
  };

  return (
    <View style={styles.wrap}>
      <Card title="Veículos">
        <Text style={styles.text}>Selecione o veículo ativo. Rastreamento, odômetro e cálculos usam o veículo ativo.</Text>
        {vehicles.length === 0 ? <Text style={styles.hint}>Nenhum veículo cadastrado ainda.</Text> : null}
        {vehicles.map((v) => {
          const selected = activeVehicle?.id === v.id;
          return (
            <Pressable
              key={v.id}
              style={[styles.vehicleRow, selected && styles.vehicleRowSelected]}
              onPress={() => void setActiveVehicle(v.id)}
              accessibilityRole="button"
              accessibilityLabel={`Selecionar veículo ${v.name}`}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.vehicleName}>{selected ? '● ' : '○ '}{v.name}</Text>
                <Text style={styles.hint}>{String(v.type)} • {v.tankCapacityLiters} L • {v.initialKmPerLiter} km/L</Text>
              </View>
              {editingId === v.id ? (
                <View style={{ flex: 1, gap: 6 }}>
                  <TextField value={editingName} onChangeText={setEditingName} placeholder="Nome do veículo" keyboardType="default" />
                  <View style={styles.row}>
                    <Button label="Salvar" variant="ghost" compact onPress={() => void saveRename(v)} />
                    <Button label="Cancelar" variant="ghost" compact onPress={() => { setEditingId(null); setEditingName(''); }} />
                  </View>
                </View>
              ) : (
                <Button label="Renomear" variant="ghost" compact onPress={() => onRename(v)} />
              )}
              {!v.isDefault ? (
                <Button
                  label="Excluir"
                  variant="ghost"
                  compact
                  onPress={() => {
                    Alert.alert('Excluir veículo', `Excluir "${v.name}"? Os registros existentes ficam no banco, mas não aparecerão na seleção atual.`, [
                      { text: 'Cancelar', style: 'cancel' },
                      { text: 'Excluir', style: 'destructive', onPress: () => void removeVehicle(v.id) },
                    ]);
                  }}
                />
              ) : null}
            </Pressable>
          );
        })}

        <View style={styles.block}>
          <Text style={styles.text}>Adicionar veículo</Text>
          <View style={styles.row}>
            {(['moto', 'carro', 'outro'] as const).map((t) => (
              <Pressable key={t} style={[styles.typeChip, newType === t && styles.typeChipSelected]} onPress={() => setNewType(t)}>
                <Text style={[styles.typeChipText, newType === t && styles.typeChipTextSelected]}>{t}</Text>
              </Pressable>
            ))}
          </View>
          <TextField value={newName} onChangeText={setNewName} placeholder="Nome/apelido (ex.: CG 160)" accessibilityLabel="Nome do veículo" keyboardType="default" />
          <Button label="Adicionar veículo" onPress={() => void saveNewVehicle()} variant="ghost" />
        </View>
      </Card>
      <Card title="Calibrar consumo">
        <Text style={styles.text}>Abasteceu até encher?{informe(km)}</Text>
        <Text style={styles.text}>
          Média antes: {fmt(priorKmPerLiter)}
          {lastCalib == null ? ' (valor inicial, ainda sem calibração real)' : ''}
        </Text>

        <TextField
          value={liters}
          onChangeText={setLiters}
          placeholder="litros que entraram (ex.: 7,4)"
          accessibilityLabel="Litros que entraram"
          testID="calibrate-liters"
        />

        {suggest != null ? (
          <Text style={styles.hint}>Isso dá {fmt(suggest)} neste trecho.</Text>
        ) : null}

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Button label="Registrar tanque cheio" onPress={submit} testID="calibrate-submit" />

        <Text style={styles.hint}>
          O app só aceita trechos de pelo menos {settings.minCalibrationDistanceKm} km para
          calibrar, e usa a média dos últimos {settings.calibrationWindow} trechos.
        </Text>
      </Card>

      <Card title="Fator de calibração do GPS">
        <Text style={styles.text}>
          Se o GPS marca sempre mais (ou menos) que o odômetro real, ajuste o fator. Ex.: se marca 10% a mais, use 0,90.
        </Text>
        <View style={styles.row}>
          <View style={styles.field}>
            <TextField
              value={calibFactor}
              onChangeText={setCalibFactor}
              align="right"
              accessibilityLabel="Fator de calibração GPS"
            />
          </View>
          <Button
            label="Salvar fator"
            onPress={() => {
              const n = parseDecimal(calibFactor);
              if (n > 0 && Number.isFinite(n)) {
                void TanqueTracking.setSetting('gps_calibration_factor', String(n));
              }
            }}
            variant="ghost"
            compact
          />
        </View>
        <Text style={styles.hint}>Valor padrão 1,00 (sem ajuste). Aplicado a novos trechos gravados.</Text>
      </Card>

      <Card title="Usar um consumo fixo">
        <Text style={styles.text}>
          Se você sabe o número do manual ou do painel, pode travar esse valor. Ele
          passa a valer em vez da média medida pelo app.
        </Text>
        <ManualConsumption
          current={settings.consumptionOverrideKmPerLiter ?? priorKmPerLiter}
          locked={settings.consumptionOverrideKmPerLiter != null}
          onSave={(kmPerLiter) => void setConsumptionOverride(kmPerLiter)}
          onClear={() => void setConsumptionOverride(null)}
        />
        {settings.consumptionOverrideKmPerLiter == null && lastCalib != null ? (
          <Text style={styles.hint}>
            Sem consumo fixo, o app usa {fmt(lastCalib)} — a média dos trechos
            calibrados.
          </Text>
        ) : null}
      </Card>
    </View>
  );
}

function ManualConsumption({
  current,
  locked,
  onSave,
  onClear,
}: {
  current: number;
  locked: boolean;
  onSave: (v: number) => void;
  onClear: () => void;
}) {
  const [v, setV] = useState(String(current).replace('.', ','));

  return (
    <View style={styles.block}>
      <View style={styles.row}>
        <View style={styles.field}>
          <TextField
            value={v}
            onChangeText={setV}
            align="right"
            accessibilityLabel="Consumo fixo em km por litro"
          />
        </View>
        <Button
          label={locked ? 'Atualizar' : 'Travar'}
          onPress={() => {
            const n = parseDecimal(v);
            if (n > 0) onSave(n);
          }}
          variant="ghost"
          compact
        />
      </View>
      {locked ? (
        <Button label="Voltar a usar o consumo medido" onPress={onClear} variant="ghost" compact />
      ) : null}
    </View>
  );
}

function v0(input: string): number {
  const n = parseDecimal(input);
  return Number.isFinite(n) ? n : 0;
}

function fmt(kmPerLiter: number): string {
  return `${kmPerLiter.toFixed(1).replace('.', ',')} km/l`;
}

function informe(km: number): string {
  return ` O trecho atual tem ${km.toFixed(1).replace('.', ',')} km desde o último tanque cheio.`;
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md },
  text: { color: color.textBody, fontSize: 14, lineHeight: 20 },
  hint: { color: color.textMuted, fontSize: 12, lineHeight: 17 },
  error: { color: color.bad, fontSize: 13 },
  row: { flexDirection: 'row', gap: spacing.md, alignItems: 'center', flexWrap: 'wrap' },
  field: { flex: 1 },
  block: { gap: spacing.sm },
  vehicleRow: { gap: spacing.xs, paddingVertical: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.border },
  vehicleRowSelected: { backgroundColor: color.surfaceAlt, borderRadius: radius.md, paddingHorizontal: spacing.sm },
  vehicleName: { color: color.text, fontSize: 14, fontWeight: '700' },
  typeChip: { paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: 999, borderWidth: 1, borderColor: color.border, backgroundColor: color.surfaceAlt },
  typeChipSelected: { borderColor: color.accent, backgroundColor: '#1e2f4a' },
  typeChipText: { color: color.textMuted, fontSize: 12, fontWeight: '700' },
  typeChipTextSelected: { color: color.text },
});