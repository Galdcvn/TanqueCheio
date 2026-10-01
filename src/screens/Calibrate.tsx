import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { useFuel } from '../fuel/FuelContext';
import { parseDecimal } from '../fuel/format';

/**
 * RF7: calibracao. "Tanque cheio" e o unico evento que recalcula o consumo
 * (km/l real = km do trecho / litros repostos), com media movel dos ultimos
 * trechos validos.
 */
export default function Calibrate() {
  const { state, dashboard, addRefuel, settings, setConsumptionOverride } = useFuel();
  const [liters, setLiters] = useState('');
  const [error, setError] = useState<string | null>(null);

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
      // Registrar um tanque cheio muda o painel inteiro; voltar para ele faz
      // sentido porque e la que o novo consumo aparece.
      router.replace('/');
    });
  };

  const suggest = km > 0 && v0(liters) > 0 ? km / v0(liters) : null;

  return (
    <View style={styles.panel}>
      <Text style={styles.title}>Calibrar consumo</Text>
      <Text style={styles.text}>
        Abasteceu ate encher?{informe(km)}
      </Text>
      <Text style={styles.text}>
        Media antes: {fmt(priorKmPerLiter)}
        {lastCalib == null ? ' (valor inicial, ainda sem calibracao real)' : ''}
      </Text>

      <TextInput
        style={styles.input}
        value={liters}
        onChangeText={setLiters}
        placeholder="litros que entraram (ex.: 7,4)"
        placeholderTextColor="#6b7280"
        keyboardType="decimal-pad"
      />

      {suggest != null ? (
        <Text style={styles.hint}>Isso da {fmt(suggest)} neste trecho.</Text>
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Pressable style={styles.primary} onPress={submit}>
        <Text style={styles.primaryText}>Registrar tanque cheio</Text>
      </Pressable>

      <Text style={styles.hint}>
        O app so aceita trechos de pelo menos {settings.minCalibrationDistanceKm} km para
        calibrar, e usa a media dos ultimos {settings.calibrationWindow} trechos.
      </Text>

      <Text style={styles.title}>Usar um consumo fixo</Text>
      <Text style={styles.text}>
        Se voce sabe o numero do manual ou do painel, pode travar esse valor. Ele
        passa a valer em vez da media medida pelo app.
      </Text>
      <ManualConsumption
        current={settings.consumptionOverrideKmPerLiter ?? priorKmPerLiter}
        locked={settings.consumptionOverrideKmPerLiter != null}
        onSave={(kmPerLiter) => void setConsumptionOverride(kmPerLiter)}
        onClear={() => void setConsumptionOverride(null)}
      />
      {settings.consumptionOverrideKmPerLiter == null && lastCalib != null ? (
        <Text style={styles.hint}>
          Sem consumo fixo, o app usa {fmt(lastCalib)} — a media dos trechos
          calibrados.
        </Text>
      ) : null}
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
        <TextInput
          style={[styles.input, styles.inputInline]}
          value={v}
          onChangeText={setV}
          keyboardType="decimal-pad"
          placeholderTextColor="#6b7280"
        />
        <Pressable
          style={styles.ghost}
          onPress={() => {
            const n = parseDecimal(v);
            if (n > 0) onSave(n);
          }}
        >
          <Text style={styles.ghostText}>{locked ? 'Atualizar' : 'Travar'}</Text>
        </Pressable>
      </View>
      {locked ? (
        <Pressable style={styles.ghost} onPress={onClear}>
          <Text style={styles.ghostText}>Voltar a usar o consumo medido</Text>
        </Pressable>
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
  return ` O trecho atual tem ${km.toFixed(1).replace('.', ',')} km desde o ultimo tanque cheio.`;
}

const styles = StyleSheet.create({
  panel: { backgroundColor: '#181b22', borderRadius: 14, padding: 16, gap: 10 },
  title: { color: '#f5f7fa', fontSize: 16, fontWeight: '700' },
  text: { color: '#e5e7eb', fontSize: 14, lineHeight: 20 },
  hint: { color: '#8b93a1', fontSize: 12, lineHeight: 17 },
  error: { color: '#fca5a5', fontSize: 13 },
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
  inputInline: { minWidth: 90, textAlign: 'right' },
  row: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  block: { gap: 8 },
  primary: { backgroundColor: '#2563eb', borderRadius: 10, paddingVertical: 13, alignItems: 'center' },
  primaryText: { color: '#fff', fontWeight: '700' },
  ghost: {
    borderWidth: 1,
    borderColor: '#374151',
    borderRadius: 10,
    paddingVertical: 11,
    paddingHorizontal: 18,
  },
  ghostText: { color: '#d1d5db', fontWeight: '600' },
});
