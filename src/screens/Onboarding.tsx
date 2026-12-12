import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useFuel } from '../fuel/FuelContext';
import { parseDecimal } from '../fuel/format';
import { color, radius, spacing } from '../theme';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { TextField } from '../components/ui/TextField';

type VehicleType = 'moto' | 'carro' | 'outro';

type Preset = {
  label: string;
  description: string;
  tankCapacityLiters: string;
  initialKmPerLiter: string;
  reserveThresholdLiters: string;
};

const PRESETS: Record<VehicleType, Preset> = {
  moto: {
    label: 'Moto',
    description: 'Valores iniciais comuns para moto (você pode ajustar).',
    tankCapacityLiters: '11,6',
    initialKmPerLiter: '31',
    reserveThresholdLiters: '1,5',
  },
  carro: {
    label: 'Carro',
    description: 'Valores iniciais comuns para carro (você pode ajustar).',
    tankCapacityLiters: '50',
    initialKmPerLiter: '11',
    reserveThresholdLiters: '5',
  },
  outro: {
    label: 'Outro',
    description: 'Informe os dados do seu veículo.',
    tankCapacityLiters: '',
    initialKmPerLiter: '',
    reserveThresholdLiters: '',
  },
};

export default function Onboarding() {
  const { completeOnboarding } = useFuel();
  const [type, setType] = useState<VehicleType>('moto');
  const [cap, setCap] = useState(PRESETS.moto.tankCapacityLiters);
  const [consumption, setConsumption] = useState(PRESETS.moto.initialKmPerLiter);
  const [reserve, setReserve] = useState(PRESETS.moto.reserveThresholdLiters);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const preset = useMemo(() => PRESETS[type], [type]);

  const selectType = (next: VehicleType) => {
    setType(next);
    const p = PRESETS[next];
    setCap(p.tankCapacityLiters);
    setConsumption(p.initialKmPerLiter);
    setReserve(p.reserveThresholdLiters);
    setError(null);
  };

  const submit = async () => {
    const tankCapacityLiters = parseDecimal(cap);
    const initialKmPerLiter = parseDecimal(consumption);
    const reserveThresholdLiters = parseDecimal(reserve);

    if (!Number.isFinite(tankCapacityLiters) || tankCapacityLiters <= 0) {
      setError('Informe a capacidade do tanque (em litros).');
      return;
    }
    if (!Number.isFinite(initialKmPerLiter) || initialKmPerLiter <= 0) {
      setError('Informe o consumo médio (km por litro).');
      return;
    }
    if (!Number.isFinite(reserveThresholdLiters) || reserveThresholdLiters < 0) {
      setError('Informe o nível de reserva (em litros).');
      return;
    }
    if (reserveThresholdLiters >= tankCapacityLiters) {
      setError('A reserva deve ser menor que a capacidade do tanque.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await completeOnboarding({
        tankCapacityLiters,
        initialKmPerLiter,
        reserveThresholdLiters,
      });
      // Cria/atualiza o veículo padrão com os valores informados (migração suave).
      try {
        const { default: TanqueTracking } = await import('../../modules/tanque-tracking/src/TanqueTrackingModule');
        const active = await TanqueTracking.getActiveVehicle().catch(() => null);
        const name = type === 'moto' ? 'Minha moto' : type === 'carro' ? 'Meu carro' : 'Meu veículo';
        if (active?.id) {
          await TanqueTracking.updateVehicle({
            id: active.id,
            name: active.name || name,
            type,
            tankCapacityLiters,
            initialKmPerLiter,
            reserveThresholdLiters,
            consumptionOverrideKmPerLiter: null,
            calibrationWindow: 5,
            minCalibrationDistanceKm: 50,
            odometerInitialMeters: 0,
            isDefault: true,
          });
        } else {
          await TanqueTracking.createVehicle({
            name,
            type,
            tankCapacityLiters,
            initialKmPerLiter,
            reserveThresholdLiters,
            consumptionOverrideKmPerLiter: null,
            calibrationWindow: 5,
            minCalibrationDistanceKm: 50,
            odometerInitialMeters: 0,
            isDefault: true,
          });
        }
      } catch {
        // onboarding já foi salvo nas settings; veículo pode ser criado depois
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.overlay}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.eyebrow}>Bem-vindo</Text>
        <Text style={styles.title}>Configure seu veículo</Text>
        <Text style={styles.subtitle}>
          Isso personaliza o cálculo de combustível. Você pode mudar depois em Configurações.
        </Text>

        <Card>
          <Text style={styles.label}>Tipo de veículo</Text>
          <View style={styles.typeRow}>
            {(Object.keys(PRESETS) as VehicleType[]).map((key) => {
              const selected = type === key;
              return (
                <Pressable
                  key={key}
                  style={[styles.typeOption, selected && styles.typeOptionSelected]}
                  onPress={() => selectType(key)}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`Selecionar ${PRESETS[key].label}`}
                  testID={`onboarding-type-${key}`}
                >
                  <Text style={[styles.typeText, selected && styles.typeTextSelected]}>
                    {PRESETS[key].label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.hint}>{preset.description}</Text>
        </Card>

        <Card title="Dados do veículo">
          <TextField
            label="Capacidade do tanque (L)"
            value={cap}
            onChangeText={setCap}
            placeholder="Ex.: 50"
            accessibilityLabel="Capacidade do tanque em litros"
            testID="onboarding-capacity"
            keyboardType="default"
          />
          <TextField
            label="Consumo médio (km/L)"
            value={consumption}
            onChangeText={setConsumption}
            placeholder="Ex.: 11"
            accessibilityLabel="Consumo médio em quilômetros por litro"
            testID="onboarding-consumption"
            keyboardType="default"
          />
          <TextField
            label="Reserva (L)"
            value={reserve}
            onChangeText={setReserve}
            placeholder="Ex.: 5"
            accessibilityLabel="Reserva em litros"
            testID="onboarding-reserve"
            keyboardType="default"
          />
          <Text style={styles.hint}>
            Dica: use o consumo real do seu uso (não o do fabricante) para uma estimativa melhor.
          </Text>
        </Card>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Button
          label={saving ? 'Salvando...' : 'Começar'}
          onPress={() => void submit()}
          disabled={saving}
          busy={saving}
          testID="onboarding-submit"
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: color.bg,
    zIndex: 20,
  },
  content: {
    padding: spacing.lg,
    paddingTop: 56,
    gap: spacing.md,
    paddingBottom: 40,
  },
  eyebrow: {
    color: color.accent,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  title: { color: color.text, fontSize: 30, fontWeight: '800' },
  subtitle: { color: color.textMuted, fontSize: 14, lineHeight: 20 },
  label: { color: color.textMuted, fontSize: 12, marginBottom: spacing.xs },
  typeRow: { flexDirection: 'row', gap: spacing.sm },
  typeOption: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: color.border,
    backgroundColor: color.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
  },
  typeOptionSelected: {
    borderColor: color.accent,
    backgroundColor: '#1e2f4a',
  },
  typeText: { color: color.textMuted, fontSize: 14, fontWeight: '700' },
  typeTextSelected: { color: color.text },
  hint: { color: color.textMuted, fontSize: 12, lineHeight: 17 },
  error: { color: color.bad, fontSize: 13 },
});
