import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useFuel } from '../fuel/FuelContext';
import {
  fmtBRL,
  fmtConsumption,
  fmtKm,
  fmtKmPrecise,
  fmtLiters,
  fmtOdometer,
  fmtPricePerLiter,
  parseDecimal,
} from '../fuel/format';
import { color, radius, spacing, touchTarget } from '../theme';
import FuelGauge from '../components/FuelGauge';
import { Banner } from '../components/ui/Banner';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Sheet } from '../components/ui/Sheet';
import { TextField } from '../components/ui/TextField';
import { TrackingCard } from '../components/TrackingCard';

/** Ações ocasionais que saem da rolagem principal. */
type SheetKind = 'level';

export default function Dashboard() {
  const {
    settings,
    refuels,
    odometerMeters,
    gpsOdometerMeters,
    dashboard,
    suggestion,
    activeVehicle,
    setNotice,
    addAdjustment,
    acceptSuggestion,
    dismissSuggestion,
  } = useFuel();

  const latestWithCost = refuels.find(
    (r) => r.totalCost != null && Number.isFinite(r.totalCost) && r.totalCost > 0 && r.liters > 0
  );
  const lastPricePerLiter =
    latestWithCost && latestWithCost.totalCost != null
      ? latestWithCost.totalCost / latestWithCost.liters
      : null;
  const litersToFill = Math.max(0, settings.tankCapacityLiters - dashboard.litersRemaining);
  const estimatedFillCost = lastPricePerLiter != null ? litersToFill * lastPricePerLiter : null;

  const [level, setLevel] = useState('');
  const [sheet, setSheet] = useState<SheetKind | null>(null);

  const submitLevel = () => {
    const v = parseDecimal(level);
    if (!Number.isFinite(v)) {
      setNotice('Nível inválido.');
      return;
    }
    setLevel('');
    setSheet(null);
    void addAdjustment(v);
  };

  return (
    <View style={styles.wrap}>
      <Card title={activeVehicle?.name ? `Painel • ${activeVehicle.name}` : 'Painel'}>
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
        <View style={styles.line}>
          <Text style={styles.lineLabel}>Último preço/L</Text>
          <Text style={styles.lineValue}>{fmtPricePerLiter(lastPricePerLiter)}</Text>
        </View>
        <View style={styles.line}>
          <Text style={styles.lineLabel}>Próx. abastecimento (est.)</Text>
          <Text style={styles.lineValue}>
            {estimatedFillCost != null ? `~${fmtBRL(estimatedFillCost)}` : '—'}
          </Text>
        </View>

        {dashboard.isReserve ? <Banner tone="warn">Reserva: tá na hora de abastecer.</Banner> : null}
        {dashboard.isEmpty ? <Banner tone="bad">Tanque estimado vazio.</Banner> : null}
        {dashboard.capacityWarning ? (
          <Banner tone="warn">{dashboard.capacityWarning}</Banner>
        ) : null}
      </Card>

      <TrackingCard />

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

      <View style={styles.secondary}>
        <SecondaryButton label="Corrigir nível" onPress={() => setSheet('level')} />
      </View>

      <Sheet visible={sheet === 'level'} title="Corrigir nível" onClose={() => setSheet(null)}>
        <Text style={styles.text}>
          Diga quantos litros tem no tanque agora. Isso não mexe no consumo calibrado —
          só reposiciona o nível estimado.
        </Text>
        <TextField
          value={level}
          onChangeText={setLevel}
          placeholder="litros que tenho agora (ex.: 4)"
          accessibilityLabel="Nível atual em litros"
          testID="level-liters"
        />
        <Button label="Corrigir nível" onPress={submitLevel} testID="level-submit" />
      </Sheet>
    </View>
  );
}

function SecondaryButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Button label={label} variant="ghost" onPress={onPress} style={styles.secondaryButton} />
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
  row: { flexDirection: 'row', gap: spacing.md },
  suggest: { borderWidth: 1, borderColor: color.warn },
  secondary: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  secondaryButton: {
    flexGrow: 1,
    flexBasis: 140,
    borderRadius: radius.md,
    minHeight: touchTarget,
  },
});
