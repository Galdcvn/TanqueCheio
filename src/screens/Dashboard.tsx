import { useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { useFuel } from '../fuel/FuelContext';
import { fmtConsumption, fmtKm, fmtKmPrecise, fmtLiters, fmtOdometer, parseDecimal } from '../fuel/format';
import type { Settings } from '../fuel/types';
import FuelGauge from '../components/FuelGauge';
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
      setNotice('Valor de litros invalido.');
      return;
    }
    setLiters('');
    void addRefuel(v, isFull);
  };

  const submitLevel = () => {
    const v = parseDecimal(level);
    if (!Number.isFinite(v)) {
      setNotice('Nivel invalido.');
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
      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Painel</Text>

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
          <Metric label="Consumo medio" value={fmtConsumption(dashboard.consumptionKmPerLiter)} />
        </View>

        <View style={styles.line}>
          <Text style={styles.lineLabel}>Km desde o ultimo abastecimento</Text>
          <Text style={styles.lineValue}>{fmtKmPrecise(dashboard.distanceSinceReferenceKm)}</Text>
        </View>
        <View style={styles.line}>
          <Text style={styles.lineLabel}>Odometro do app</Text>
          <Text style={styles.lineValue}>{fmtOdometer(odometerMeters)}</Text>
        </View>
        <View style={styles.line}>
          <Text style={styles.lineLabel}>Somente GPS</Text>
          <Text style={styles.lineValue}>{fmtOdometer(gpsOdometerMeters)}</Text>
        </View>

        {dashboard.isReserve ? (
          <Text style={styles.bannerWarn}>Reserva: ta na hora de abastecer.</Text>
        ) : null}
        {dashboard.isEmpty ? (
          <Text style={styles.bannerBad}>Tanque estimado vazio.</Text>
        ) : null}
        {dashboard.capacityWarning ? (
          <Text style={styles.bannerWarn}>{dashboard.capacityWarning}</Text>
        ) : null}
      </View>

      {suggestion ? (
        <View style={[styles.panel, styles.suggest]}>
          <Text style={styles.panelTitle}>Capacidade do tanque</Text>
          <Text style={styles.text}>{suggestion.reason}</Text>
          <View style={styles.row}>
            <Pressable style={styles.primary} onPress={() => void acceptSuggestion()}>
              <Text style={styles.primaryText}>
                Atualizar para {String(suggestion.suggestedLiters).replace('.', ',')} L
              </Text>
            </Pressable>
            <Pressable style={styles.ghost} onPress={dismissSuggestion}>
              <Text style={styles.ghostText}>Recusar</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Registrar abastecimento</Text>
        <TextInput
          style={styles.input}
          value={liters}
          onChangeText={setLiters}
          placeholder="litros colocados (ex.: 8,5)"
          placeholderTextColor="#6b7280"
          keyboardType="decimal-pad"
        />
        <View style={styles.switchRow}>
          <Text style={styles.text}>Encheu o tanque</Text>
          <Switch value={isFull} onValueChange={setIsFull} />
        </View>
        <Pressable style={styles.primary} onPress={submitRefuel}>
          <Text style={styles.primaryText}>Registrar abastecimento</Text>
        </Pressable>
        <Text style={styles.hint}>
          "Encheu o tanque" e o unico jeito de calibrar o consumo. Abastecimento
          parcial apenas soma ao nivel estimado.
        </Text>
      </View>

      <ManualDistance />

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Corrigir nivel</Text>
        <TextInput
          style={styles.input}
          value={level}
          onChangeText={setLevel}
          placeholder="litros que tenho agora (ex.: 4)"
          placeholderTextColor="#6b7280"
          keyboardType="decimal-pad"
        />
        <Pressable style={styles.primary} onPress={submitLevel}>
          <Text style={styles.primaryText}>Corrigir nivel</Text>
        </Pressable>
      </View>

      <View style={styles.panel}>
        <Pressable
          style={styles.switchRow}
          onPress={() => setShowSettings((v) => !v)}
        >
          <Text style={styles.panelTitle}>Configuracoes</Text>
          <Text style={styles.text}>{showSettings ? '-' : '+'}</Text>
        </Pressable>

        {showSettings ? (
          <View style={styles.settingsBody}>
            <Labeled
              label="Capacidade do tanque (L)"
              value={cap}
              onChange={setCap}
            />
            <Labeled
              label="Consumo inicial (km/l)"
              value={init}
              onChange={setInit}
            />
            {settings.consumptionOverrideKmPerLiter != null ? (
              <Text style={styles.hint}>
                Consumo travado em{' '}
                {settings.consumptionOverrideKmPerLiter.toFixed(1).replace('.', ',')} km/l
                (veja a aba Calibrar). Este valor inicial so vale sem calibracao.
              </Text>
            ) : null}
            <Labeled
              label="Limite de reserva (L)"
              value={reserve}
              onChange={setReserve}
            />
            <Pressable style={styles.primary} onPress={submitSettings}>
              <Text style={styles.primaryText}>Salvar configuracoes</Text>
            </Pressable>
            <Text style={styles.hint}>
              Trechos com menos de {settings.minCalibrationDistanceKm} km nao
              calibram o consumo (media movel de {settings.calibrationWindow} trechos).
            </Text>
          </View>
        ) : null}
      </View>

      {notice ? <Text style={styles.notice}>{notice}</Text> : null}

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Ultimos abastecimentos</Text>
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
      </View>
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
  return (
    <View style={styles.metric}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text
        style={[
          styles.metricValue,
          tone === 'good' ? styles.good : null,
          tone === 'warn' ? styles.warn : null,
          tone === 'bad' ? styles.bad : null,
        ]}
      >
        {value}
      </Text>
    </View>
  );
}

function Labeled({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <View style={styles.labeled}>
      <Text style={styles.lineLabel}>{label}</Text>
      <TextInput
        style={[styles.input, styles.inputInline]}
        value={value}
        onChangeText={onChange}
        keyboardType="decimal-pad"
        placeholderTextColor="#6b7280"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 14 },
  panel: {
    backgroundColor: '#181b22',
    borderRadius: 14,
    padding: 16,
    gap: 10,
  },
  panelTitle: { color: '#f5f7fa', fontSize: 16, fontWeight: '700' },
  bigRow: { flexDirection: 'row', gap: 12 },
  metric: { flex: 1, gap: 2 },
  metricLabel: { color: '#8b93a1', fontSize: 12 },
  metricValue: { color: '#f5f7fa', fontSize: 26, fontWeight: '800' },
  good: { color: '#4ade80' },
  warn: { color: '#fbbf24' },
  bad: { color: '#f87171' },
  line: { flexDirection: 'row', justifyContent: 'space-between' },
  lineLabel: { color: '#8b93a1', fontSize: 13 },
  lineValue: { color: '#e5e7eb', fontSize: 13, fontWeight: '600' },
  text: { color: '#e5e7eb', fontSize: 14 },
  hint: { color: '#8b93a1', fontSize: 12, lineHeight: 17 },
  notice: { color: '#93c5fd', fontSize: 13, paddingHorizontal: 4 },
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
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  primary: {
    backgroundColor: '#2563eb',
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: 'center',
  },
  primaryText: { color: '#fff', fontWeight: '700' },
  ghost: {
    borderWidth: 1,
    borderColor: '#374151',
    borderRadius: 10,
    paddingVertical: 13,
    paddingHorizontal: 18,
    alignItems: 'center',
  },
  ghostText: { color: '#d1d5db', fontWeight: '600' },
  row: { flexDirection: 'row', gap: 10 },
  suggest: { borderWidth: 1, borderColor: '#f59e0b' },
  settingsBody: { gap: 10 },
  labeled: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  listRow: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#2a2f3a', paddingTop: 8 },
  bannerWarn: {
    color: '#fbbf24',
    fontSize: 13,
    backgroundColor: '#3a2f12',
    borderRadius: 8,
    padding: 8,
  },
  bannerBad: {
    color: '#fecaca',
    fontSize: 13,
    backgroundColor: '#3b1d1d',
    borderRadius: 8,
    padding: 8,
  },
});