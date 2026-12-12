import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';

import TanqueTracking from '../../modules/tanque-tracking';
import { useFuel } from '../fuel/FuelContext';
import { fmtBRL, fmtConsumption, fmtKm, fmtKmPrecise, fmtLiters, fmtOdometer, fmtPricePerLiter, parseDecimal } from '../fuel/format';
import type { Settings } from '../fuel/types';
import { color, radius, spacing, touchTarget } from '../theme';
import FuelGauge from '../components/FuelGauge';
import SpeedGauge from '../components/SpeedGauge';
import { Banner } from '../components/ui/Banner';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Sheet } from '../components/ui/Sheet';
import { TextField } from '../components/ui/TextField';
import ManualDistance from './ManualDistance';
import { useTracking } from '../tracking/useTracking';

/** Painel apos o abandono dos cinco cartoes empilhados, na ordem de uso. */
type SheetKind = 'level' | 'manual' | 'settings';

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
    addRefuel,
    addAdjustment,
    saveSettings,
    acceptSuggestion,
    dismissSuggestion,
  } = useFuel();
  const { status: trackingStatus } = useTracking();

  const [liters, setLiters] = useState('');
  const [totalCost, setTotalCost] = useState('');
  const [isFull, setIsFull] = useState(true);
  const [level, setLevel] = useState('');
  const [cap, setCap] = useState(String(settings.tankCapacityLiters).replace('.', ','));
  const [init, setInit] = useState(String(settings.initialKmPerLiter).replace('.', ','));
  const [reserve, setReserve] = useState(
    String(settings.reserveThresholdLiters).replace('.', ',')
  );
  const [sheet, setSheet] = useState<SheetKind | null>(null);
  const [overlayPerm, setOverlayPerm] = useState<boolean>(() => {
    try {
      return TanqueTracking.hasOverlayPermission();
    } catch {
      return false;
    }
  });
  const [overlayBusy, setOverlayBusy] = useState(false);

  useEffect(() => {
    try {
      setOverlayPerm(TanqueTracking.hasOverlayPermission());
    } catch {
      setOverlayPerm(false);
    }
  }, []);

  const refreshOverlayPerm = () => {
    try {
      setOverlayPerm(TanqueTracking.hasOverlayPermission());
    } catch {
      setOverlayPerm(false);
    }
  };

  const requestOverlayPerm = async () => {
    setOverlayBusy(true);
    try {
      await TanqueTracking.requestOverlayPermission();
      setNotice('Conceda "Sobrepor a outros apps" nas configurações e volte para o app.');
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Não foi possível abrir as configurações de overlay.');
    } finally {
      setOverlayBusy(false);
    }
  };

  const startOverlay = async () => {
    setOverlayBusy(true);
    try {
      await TanqueTracking.startOverlay();
      refreshOverlayPerm();
      setNotice('Overlay iniciado.');
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Não foi possível iniciar o overlay.');
      refreshOverlayPerm();
    } finally {
      setOverlayBusy(false);
    }
  };

  const stopOverlay = async () => {
    setOverlayBusy(true);
    try {
      await TanqueTracking.stopOverlay();
      setNotice('Overlay parado.');
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Não foi possível parar o overlay.');
    } finally {
      setOverlayBusy(false);
    }
  };

  const submitRefuel = () => {
    const v = parseDecimal(liters);
    if (!Number.isFinite(v)) {
      setNotice('Valor de litros inválido.');
      return;
    }
    const costRaw = totalCost.trim() === '' ? null : parseDecimal(totalCost);
    if (costRaw !== null && (!Number.isFinite(costRaw) || costRaw < 0)) {
      setNotice('Valor pago inválido.');
      return;
    }
    setLiters('');
    setTotalCost('');
    void addRefuel(v, isFull, costRaw);
  };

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
    setSheet(null);
    void saveSettings(next);
  };

  const latest = refuels[0];
  const latestWithCost = refuels.find(
    (r) => r.totalCost != null && Number.isFinite(r.totalCost) && r.totalCost > 0 && r.liters > 0
  );
  const lastPricePerLiter =
    latestWithCost && latestWithCost.totalCost != null ? latestWithCost.totalCost / latestWithCost.liters : null;
  const litersToFill = Math.max(0, settings.tankCapacityLiters - dashboard.litersRemaining);
  const estimatedFillCost = lastPricePerLiter != null ? litersToFill * lastPricePerLiter : null;

  return (
    <View style={styles.wrap}>
      <Card title={activeVehicle?.name ? `Painel • ${activeVehicle.name}` : 'Painel'}>
        {trackingStatus.isRunning ? (
          <View style={styles.gaugeRow}>
            <View style={styles.gaugeCell}>
              <FuelGauge
                dashboard={dashboard}
                capacityLiters={settings.tankCapacityLiters}
                reserveLiters={settings.reserveThresholdLiters}
                size={150}
              />
            </View>
            <View style={styles.gaugeCell}>
              <SpeedGauge speedMps={trackingStatus.currentSpeedMps} size={150} />
            </View>
          </View>
        ) : (
          <FuelGauge
            dashboard={dashboard}
            capacityLiters={settings.tankCapacityLiters}
            reserveLiters={settings.reserveThresholdLiters}
          />
        )}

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

      {/* A acao frequente fica no corpo da tela, nunca atras de um cartao. */}
      <Card title="Abastecer">
        <TextField
          value={liters}
          onChangeText={setLiters}
          placeholder="litros colocados (ex.: 8,5)"
          accessibilityLabel="Litros colocados"
          testID="refuel-liters"
        />
        <TextField
          value={totalCost}
          onChangeText={setTotalCost}
          placeholder="valor pago em R$ (ex.: 42,50) — opcional"
          accessibilityLabel="Valor pago em reais"
          testID="refuel-cost"
        />
        <View style={styles.switchRow}>
          <Text style={styles.text}>Encheu o tanque</Text>
          <Switch
            value={isFull}
            onValueChange={setIsFull}
            accessibilityLabel="Encheu o tanque"
          />
        </View>
        <Button label="Registrar abastecimento" onPress={submitRefuel} testID="refuel-submit" />
        <Text style={styles.hint}>
          &quot;Encheu o tanque&quot; é o único jeito de calibrar o consumo. Abastecimento
          parcial apenas soma ao nível estimado.
        </Text>
      </Card>

      {/*
        O painel mantinha uma copia da lista de abastecimentos que ja existia na
        aba Historico, sem edicao e sem exclusao. Aqui fica so o ultimo
        registro, que e o contexto de quem acabou de abastecer; a lista
        completa, com edicao e exclusao, e a aba.
      */}
      <Card>
        {latest ? (
          <View style={styles.line}>
            <Text style={styles.lineLabel}>Último abastecimento</Text>
            <Text style={styles.lineValue}>
              {fmtLiters(latest.liters)} {latest.isFull ? '(cheio)' : '(parcial)'}
            </Text>
          </View>
        ) : (
          <Text style={styles.hint}>Nenhum abastecimento registrado ainda.</Text>
        )}
        <Button
          label="Ver histórico"
          variant="ghost"
          compact
          onPress={() => router.push('/historico')}
        />
      </Card>

      <Card title="Modo Dirigir">
        <Text style={styles.hint}>
          Use o TanqueCheio por cima do Waze/Google Maps para ver consumo e velocidade enquanto navega.
        </Text>
        <Button
          label="Abrir Modo Dirigir"
          onPress={() => router.push('/rastrear')}
          testID="open-drive-mode"
        />
      </Card>

      <Card title="Overlay (flutuante)">
        <Text style={styles.hint}>
          Mostra combustível em cima de outros apps e permite ligar/parar o rastreamento.
        </Text>
        <Text style={styles.lineLabel}>Permissão: {overlayPerm ? 'concedida' : 'não concedida'}</Text>
        <View style={styles.row}>
          <Button label="Atualizar status" onPress={refreshOverlayPerm} variant="ghost" compact disabled={overlayBusy} />
          <Button label="Pedir permissão" onPress={() => void requestOverlayPerm()} variant="ghost" compact disabled={overlayBusy} />
        </View>
        <View style={styles.row}>
          <Button label="Iniciar overlay" onPress={() => void startOverlay()} compact disabled={overlayBusy || !overlayPerm} />
          <Button label="Parar overlay" onPress={() => void stopOverlay()} variant="ghost" compact disabled={overlayBusy} />
        </View>
      </Card>

      <View style={styles.secondary}>
        <SecondaryButton label="Corrigir nível" onPress={() => setSheet('level')} />
        <SecondaryButton label="Distância manual" onPress={() => setSheet('manual')} />
        <SecondaryButton label="Configurações" onPress={() => setSheet('settings')} />
      </View>

      <Sheet visible={sheet === 'level'} title="Corrigir nível" onClose={() => setSheet(null)}>
        <Text style={styles.text}>
          Diga quantos litros tem no tanque agora. Isso não mexe no consumo
          calibrado — só reposiciona o nível estimado.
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

      <Sheet
        visible={sheet === 'manual'}
        title="Distância manual"
        onClose={() => setSheet(null)}
      >
        <ManualDistance embedded />
      </Sheet>

      <Sheet
        visible={sheet === 'settings'}
        title="Configurações"
        onClose={() => setSheet(null)}
      >
        <TextField label="Capacidade do tanque (L)" value={cap} onChangeText={setCap} align="right" />
        <TextField label="Consumo inicial (km/l)" value={init} onChangeText={setInit} align="right" />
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
          Trechos com menos de {settings.minCalibrationDistanceKm} km não calibram o consumo
          (média móvel de {settings.calibrationWindow} trechos).
        </Text>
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
  gaugeRow: { flexDirection: 'row', justifyContent: 'space-evenly', alignItems: 'flex-start', gap: spacing.sm },
  gaugeCell: { flex: 1, alignItems: 'center' },
  bigRow: { flexDirection: 'row', gap: spacing.md },
  metric: { flex: 1, gap: 2 },
  metricLabel: { color: color.textMuted, fontSize: 12 },
  metricValue: { color: color.text, fontSize: 26, fontWeight: '800' },
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md },
  lineLabel: { color: color.textMuted, fontSize: 13, flex: 1 },
  lineValue: { color: color.textBody, fontSize: 13, fontWeight: '600' },
  text: { color: color.textBody, fontSize: 14 },
  hint: { color: color.textMuted, fontSize: 12, lineHeight: 17 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: touchTarget,
  },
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