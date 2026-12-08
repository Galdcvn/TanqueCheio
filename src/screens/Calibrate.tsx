import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import TanqueTracking from '../../modules/tanque-tracking';
import { useFuel } from '../fuel/FuelContext';
import { parseDecimal } from '../fuel/format';
import { color, spacing } from '../theme';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { TextField } from '../components/ui/TextField';

/**
 * RF7: calibracao. "Tanque cheio" e o unico evento que recalcula o consumo
 * (km/l real = km do trecho / litros repostos), com media movel dos ultimos
 * trechos validos.
 */
export default function Calibrate() {
  const { state, dashboard, addRefuel, settings, setConsumptionOverride } = useFuel();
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

  return (
    <View style={styles.wrap}>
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
  row: { flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
  field: { flex: 1 },
  block: { gap: spacing.sm },
});