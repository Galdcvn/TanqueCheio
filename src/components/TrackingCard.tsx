import { useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, Vibration, View } from 'react-native';

import { fmtKm, fmtSpeedKmh } from '../fuel/format';
import { color, radius, spacing } from '../theme';
import { useTracking } from '../tracking/useTracking';
import { Button } from './ui/Button';
import { Card } from './ui/Card';
import { Sheet } from './ui/Sheet';
import ManualDistance from '../screens/ManualDistance';

/** Abaixo disso não há trecho a perder: o diálogo de parada vira ruído. */
const CONFIRM_STOP_METERS = 100;

/**
 * Rastreio rápido do Painel: mostra o estado do GPS e permite iniciar/parar
 * sem sair da tela. O modo de navegação completo fica na aba Dirigir.
 */
export function TrackingCard() {
  const { status, busy, start, stop } = useTracking();
  const [manualOpen, setManualOpen] = useState(false);

  /** Relógio próprio para o tempo não congelar entre pontos do GPS. */
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const elapsed =
    status.startedAt != null ? Math.max(0, Math.floor((now - status.startedAt) / 1000)) : 0;
  const timer = `${String(Math.floor(elapsed / 60)).padStart(2, '0')}:${String(
    elapsed % 60
  ).padStart(2, '0')}`;

  const toggle = () => {
    if (!status.isRunning) {
      Vibration.vibrate(35);
      void start();
      return;
    }

    const finish = () => {
      Vibration.vibrate([0, 40, 90, 40]);
      void stop();
    };

    if (status.distanceMeters < CONFIRM_STOP_METERS) {
      finish();
      return;
    }

    Alert.alert(
      'Parar o rastreamento?',
      `O trecho atual tem ${status.distanceMeters.toFixed(0)} m e será salvo.`,
      [
        { text: 'Continuar gravando', style: 'cancel' },
        { text: 'Parar e salvar', style: 'destructive', onPress: finish },
      ]
    );
  };

  const km = status.distanceMeters / 1000;
  const source =
    status.source === 'fused'
      ? 'Fused (Play Services)'
      : status.source === 'locationmanager'
        ? 'LocationManager'
        : '—';

  return (
    <Card title="Rastreio rápido">
      <Text style={[styles.state, status.isRunning ? styles.stateOn : styles.stateOff]}>
        {status.isRunning ? 'GRAVANDO' : 'PARADO'}
      </Text>

      <View style={styles.liveRow}>
        <Metric label="Km nesta viagem" value={`${km.toFixed(3).replace('.', ',')} km`} />
        <Metric label="Tempo" value={timer} />
      </View>

      <View style={styles.speedRow}>
        <Text style={styles.speedLabel}>Velocidade</Text>
        <Text style={styles.speedValue}>{fmtSpeedKmh(status.currentSpeedMps)}</Text>
        <Text style={styles.speedHint}>tempo real (GPS)</Text>
      </View>

      <Text style={styles.meta}>
        fonte: {source} • {status.acceptedPoints} aceitos / {status.rejectedPoints} descartados
      </Text>

      {status.gapEvents > 0 ? (
        <View style={styles.signalWarn}>
          <Text style={styles.signalWarnTitle}>
            Sinal instável: {status.gapEvents}{' '}
            {status.gapEvents === 1 ? 'buraco' : 'buracos'} de sinal
          </Text>
          <Text style={styles.signalWarnText}>
            {fmtKm(status.estimatedMeters / 1000)} entraram por linha reta
            {status.distanceMeters > 0
              ? ` (${Math.round((status.estimatedMeters / status.distanceMeters) * 100)}%)`
              : ''}
            . É uma estimativa: ignora as curvas.
          </Text>
        </View>
      ) : null}

      {status.lastError ? <Text style={styles.error}>{status.lastError}</Text> : null}

      <Button
        label={status.isRunning ? 'Parar rastreamento' : 'Iniciar rastreamento'}
        onPress={toggle}
        busy={busy}
        variant={status.isRunning ? 'danger' : 'primary'}
        testID="toggle-tracking"
      />

      <Button
        label="Adicionar distância manual"
        variant="ghost"
        onPress={() => setManualOpen(true)}
        testID="open-manual-distance"
      />

      <Text style={styles.caption}>
        {status.isRunning
          ? 'Gravando. Toque para parar e salvar o trecho.'
          : 'GPS desligado. Toque para começar a gravar.'}
      </Text>

      <Sheet
        visible={manualOpen}
        title="Distância manual"
        onClose={() => setManualOpen(false)}
      >
        <ManualDistance embedded />
      </Sheet>
    </Card>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.metric}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={styles.metricValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  state: { fontSize: 13, fontWeight: '800', letterSpacing: 1.5 },
  stateOn: { color: color.good },
  stateOff: { color: color.textMuted },
  liveRow: { flexDirection: 'row', gap: spacing.lg },
  metric: { flex: 1, gap: 2 },
  metricLabel: { color: color.textMuted, fontSize: 12 },
  metricValue: { color: color.text, fontSize: 28, fontWeight: '800' },
  speedRow: {
    marginTop: spacing.xs,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.border,
    alignItems: 'flex-start',
  },
  speedLabel: { color: color.textMuted, fontSize: 12 },
  speedValue: {
    color: color.text,
    fontSize: 44,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  speedHint: { color: color.textFaint, fontSize: 11 },
  meta: { color: color.textBody, fontSize: 13 },
  signalWarn: {
    backgroundColor: color.surfaceWarn,
    borderWidth: 1,
    borderColor: color.warn,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: 2,
  },
  signalWarnTitle: { color: color.warn, fontSize: 13, fontWeight: '700' },
  signalWarnText: { color: color.textBody, fontSize: 12 },
  error: { color: color.bad, fontSize: 13 },
  caption: { color: color.textMuted, fontSize: 13, textAlign: 'center' },
});
