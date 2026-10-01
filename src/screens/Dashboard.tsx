import { useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';

import { useFuel } from '../fuel/FuelContext';
import { fmtConsumption, fmtKm, fmtKmPrecise, fmtLiters, fmtOdometer, parseDecimal } from '../fuel/format';
import type { Settings } from '../fuel/types';
import { color, spacing, touchTarget } from '../theme';
import FuelGauge from '../components/FuelGauge';
import { Banner } from '../components/ui/Banner';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { TextField } from '../components/ui/TextField';
import ManualDistance from './ManualDistance';

export default function Dashboard() {
  const {
    settings,
    refuels,
    odometerMeters,
    gpsOdometerMeters,
    dashboard,
    suggestion,
    notice,
    setNotice,
    addRefuel,
    addAdjustment,
    saveSettings,
    acceptSuggestion,
    dismissSuggestion,
  } = useFuel();

  const [liters, setLiters] = useState('');
  const [isFull, setIsFull] = useState(true);
  const [level, setLevel] = useState('');
  const [cap, setCap] = useState(String(settings.tankCapacityLiters).replace('.', ','));
  const [init, setInit] = useState(String(settings.initialKmPerLiter).replace('.', ','));
  const [reserve, setReserve] = useState(
    String(settings.reserveThresholdLiters).replace('.', ',')
  );
  const [showSettings, setShowSettings] = useState(false);

  const submitRefuel = () => {
    const v = parseDecimal(liters);
    if (!Number.isFinite(v)) {
      setNotice('Valor de litros inválido.');
      return;
    }
    setLiters('');
    void addRefuel(v, isFull);
  };

  const submitLevel = () => {
    const v = parseDecimal(level);
    if (!Number.isFinite(v)) {
      setNotice('Nível inválido.');
      return;
    }
    setLevel('');
    void addAdjustment(v);
  };

  const submitSettings = () => {
    const next: Partial<Settings> = {
      tankCapacityLiters: parseDecimal(cap),
      initialKmPerLiter: parseDecimal(init),
      reserveThresholdLiters: parseDecimal(reserve),
    };
    const bad = Object.values(next).some(
      (v) => !Number.isFinite(v as number) || (v as number) <= 0
    );
    if (bad) {
      setNotice('Todos os valores precisam ser maiores que zero.');
      return;
    }
    void saveSettings(next);
  };

  return (
    <View style={styles.wrap}>
      <Card title="Painel">
        <FuelGauge
          dashboard={dashboard}
          capacityLiters={settings.tankCapacityLiters}
          reserveLiters={settings.reserveThresholdLiters}
        />

        <View style={styles.bigRow}>
          <Metric
            label="Restantes"
            value={fmtLiters(dashboard.litersRemaining)}
            tone={dashboard.isEmpty ? 'bad' : dashboard.isReserve ? 'warn' : 'good'}
          />
          <Metric label="Autonomia" value={fmtKm(dashboard.rangeKm)} />
        </View>

        <View style={styles.bigRow}>
          <Metric label="Gastos" value={fmtLiters(dashboard.litersUsed)} />
          <Metric label="Consumo médio" value={fmtConsumption(dashboard.consumptionKmPerLiter)} />
        </View>

        <View style={styles.line}>
          <Text style={styles.lineLabel}>Km desde o último abastecimento</Text>
          <Text style={styles.lineValue}>{fmtKmPrecise(dashboard.distanceSinceReferenceKm)}</Text>
        </View>
        <View style={styles.line}>
          <Text style={styles.lineLabel}>Odômetro do app</Text>
          <Text style={styles.lineValue}>{fmtOdometer(odometerMeters)}</Text>
        </View>
        <View style={styles.line}>
          <Text style={styles.lineLabel}>Somente GPS</Text>
          <Text style={styles.lineValue}>{fmtOdometer(gpsOdometerMeters)}</Text>
        </View>

        {dashboard.isReserve ? <Banner tone="warn">Reserva: tá na hora de abastecer.</Banner> : null}
        {dashboard.isEmpty ? <Banner tone="bad">Tanque estimado vazio.</Banner> : null}
        {dashboard.capacityWarning ? (
          <Banner tone="warn">{dashboard.capacityWarning}</Banner>
        ) : null}
      </Card>

      {suggestion ? (
        <Card title="Capacidade do tanque" style={styles.suggest}>
          <Text style={styles.text}>{suggestion.reason}</Text>
          <View style={styles.row}>
            <Button
              label={`Atualizar para ${String(suggestion.suggestedLiters).replace('.', ',')} L`}
              onPress={() => void acceptSuggestion()}
            />
            <Button label="Recusar" onPress={dismissSuggestion} variant="ghost" compact />
          </View>
        </Card>
      ) : null}

      <Card title="Registrar abastecimento">
        <TextField
          value={liters}
          onChangeText={setLiters}
          placeholder="litros colocados (ex.: 8,5)"
          accessibilityLabel="Litros colocados"
          testID="refuel-liters"
        />
        <View style={styles.switchRow}>
          <Text style={styles.text}>Encheu o tanque</Text>
          <Switch value={isFull} onValueChange={setIsFull} />
        </View>
        <Button label="Registrar abastecimento" onPress={submitRefuel} testID="refuel-submit" />
        <Text style={styles.hint}>
          "Encheu o tanque" é o único jeito de calibrar o consumo. Abastecimento
          parcial apenas soma ao nível estimado.
        </Text>
      </Card>

      <ManualDistance />

      <Card title="Corrigir nível">
        <TextField
          value={level}
          onChangeText={setLevel}
          placeholder="litros que tenho agora (ex.: 4)"
          accessibilityLabel="Nível atual em litros"
          testID="level-liters"
        />
        <Button label="Corrigir nível" onPress={submitLevel} testID="level-submit" />
      </Card>

      <Card>
        <Button
          label="Configurações"
          onPress={() => setShowSettings((v) => !v)}
          variant="ghost"
          compact
          accessibilityLabel={showSettings ? 'Fechar configurações' : 'Abrir configurações'}
        />

        {showSettings ? (
          <View style={styles.settingsBody}>
            <TextField
              label="Capacidade do tanque (L)"
              value={cap}
              onChangeText={setCap}
              align="right"
            />
            <TextField
              label="Consumo inicial (km/l)"
              value={init}
              onChangeText={setInit}
              align="right"
            />
            {settings.consumptionOverrideKmPerLiter != null ? (
              <Text style={styles.hint}>
                Consumo travado em{' '}
                {settings.consumptionOverrideKmPerLiter.toFixed(1).replace('.', ',')} km/l
                (veja a aba Calibrar). Este valor inicial só vale sem calibração.
              </Text>
            ) : null}
            <TextField
              label="Limite de reserva (L)"
              value={reserve}
              onChangeText={setReserve}
              align="right"
            />
            <Button label="Salvar configurações" onPress={submitSettings} />
            <Text style={styles.hint}>
              Trechos com menos de {settings.minCalibrationDistanceKm} km não
              calibram o consumo (média móvel de {settings.calibrationWindow} trechos).
            </Text>
          </View>
        ) : null}
      </Card>

      {notice ? <Text style={styles.notice}>{notice}</Text> : null}

      <Card title="Últimos abastecimentos">
        {refuels.length === 0 ? (
          <Text style={styles.hint}>Nenhum abastecimento registrado.</Text>
        ) : (
          refuels.slice(0, 10).map((r) => (
            <View key={r.id} style={styles.listRow}>
              <Text style={styles.text}>
                {r.liters.toFixed(2).replace('.', ',')} L {r.isFull ? '(cheio)' : '(parcial)'}
              </Text>
              <Text style={styles.hint}>
                {new Date(r.createdAt).toLocaleDateString('pt-BR')} —{' '}
                {fmtOdometer(r.odometerMeters ?? 0)}
              </Text>
            </View>
          ))
        )}
      </Card>
    </View>
  );
}

function Metric({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: 'good' | 'warn' | 'bad';
}) {
  const toneColor =
    tone === 'good' ? color.good : tone === 'warn' ? color.warn : tone === 'bad' ? color.bad : null;

  return (
    <View style={styles.metric}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={[styles.metricValue, toneColor ? { color: toneColor } : null]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md },
  bigRow: { flexDirection: 'row', gap: spacing.md },
  metric: { flex: 1, gap: 2 },
  metricLabel: { color: color.textMuted, fontSize: 12 },
  metricValue: { color: color.text, fontSize: 26, fontWeight: '800' },
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md },
  lineLabel: { color: color.textMuted, fontSize: 13, flex: 1 },
  lineValue: { color: color.textBody, fontSize: 13, fontWeight: '600' },
  text: { color: color.textBody, fontSize: 14 },
  hint: { color: color.textMuted, fontSize: 12, lineHeight: 17 },
  notice: { color: color.info, fontSize: 13, paddingHorizontal: spacing.xs },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: touchTarget,
  },
  row: { flexDirection: 'row', gap: spacing.md },
  suggest: { borderWidth: 1, borderColor: color.warn },
  settingsBody: { gap: spacing.md },
  listRow: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.border,
    paddingTop: spacing.sm,
  },
});