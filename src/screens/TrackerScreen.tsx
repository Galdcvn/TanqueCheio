import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  Vibration,
  View,
} from 'react-native';


import {
  getPermissionSteps,
  isAndroid,
  openBatteryOptimizationSettings,
  openLocationSettings,
  requestBackground,
  requestForeground,
  requestNotifications,
} from '../permissions';
import type { PermissionStep } from '../permissions';
import { fmtKm, fmtSpeedKmh } from '../fuel/format';
import { useTracking } from '../tracking/useTracking';
import { color, radius, spacing } from '../theme';
import { Icon } from '../components/Icon';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';

/** Abaixo disso nao ha trecho a perder, entao o dialogo de parada e ruido. */
const CONFIRM_STOP_METERS = 100;

export default function TrackerScreen() {
  const { status, busy, start, stop, refresh } = useTracking();
  const [steps, setSteps] = useState<PermissionStep[]>([]);
  const [loadingPerms, setLoadingPerms] = useState(true);

  /**
   * Relógio próprio de 1s. O evento `onStatusChange` só chega a cada ponto GPS
   * (a cada 2s, ou vários segundos se o sinal estiver ruim), então mostrar o
   * tempo a partir de Date.now() sem um timer próprio congelava os segundos.
   */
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

  const reloadPerms = useCallback(async () => {
    const next = await getPermissionSteps();
    if (!isAndroid) {
      // A UI de permissões em degraus só existe no Android.
      setSteps([]);
    }
    setSteps(next);
    setLoadingPerms(false);
  }, []);

  useEffect(() => {
    void reloadPerms();
    // Enquanto parado nao faz sentido consultar permissao a cada 2s: o app fica
    // acordado, e o usuario nao mudou nada. So enquanto ha gravacao em curso a
    // tela precisa se atualizar sozinha (a reserva vaza permissao de localizacao
    // no meio da viagem, por exemplo).
    if (!status.isRunning) return;
    const unsub = setInterval(() => {
      void reloadPerms();
    }, 2000);
    return () => clearInterval(unsub);
  }, [reloadPerms, status.isRunning]);

  const km = status.distanceMeters / 1000;
  const missing = steps.filter((s) => !s.granted);

  /**
   * Parar e um toque so, mas e o unico que **descarta** trabalho: o trecho
   * gravado e salvo. Acidentalmente aberto pelo acesso a tela ou pela manga da
   * camisa, a pessoa perderia a viagem sem nenhum sinal de que tocou ali. Por
   * isso so perguntamos quando ha trecho de verdade para perder — abaixo de
   * `CONFIRM_STOP_METERS` o dialogo seria ruido a cada toque.
   */
  const toggleRecording = useCallback(() => {
    if (!status.isRunning) {
      // Um pulso curto no start e o retorno tátil de que o GPS pegou: olhando
      // para a moto parada no estacionamento, dava para nao ver a troca de
      // estado na tela.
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
  }, [status.isRunning, status.distanceMeters, start, stop]);

  useEffect(() => {
    if (!status.lastError) return;
    Vibration.vibrate([0, 60, 120, 60, 120, 60]);
  }, [status.lastError]);


  // Sem ScrollView aqui: cada rota ja rola dentro de <ScreenScroll>, e dois
  // ScrollViews na mesma direcao aninhados fazem o de dentro nao rolar.
  return (
    <View style={styles.content} testID="tracker-screen">
      <Card>
        <Text
          style={[
            styles.state,
            status.isRunning ? styles.stateOn : styles.stateOff,
          ]}
        >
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
          fonte:{' '}
          {status.source === 'fused'
            ? 'Fused (Play Services)'
            : status.source === 'locationmanager'
              ? 'LocationManager'
              : '—'}
          {' • '}
          {status.acceptedPoints} aceitos / {status.rejectedPoints} descartados
        </Text>

        {/*
          Qualidade do sinal. Sem isto o erro era invisível: uma viagem fechava
          em 1,3 km e só aparecia que faltava 2,2 km quando o usuário comparava
          com o Maps depois. Aqui se vê que parte da distancia veio por linha
          reta dentro de um buraco de sinal.
        */}
        {status.gapEvents > 0 ? (
          <View style={styles.signalWarn}>
            <Text style={styles.signalWarnTitle}>
              Sinal instavel: {status.gapEvents}{' '}
              {status.gapEvents === 1 ? 'buraco' : 'buracos'} de sinal
            </Text>
            <Text style={styles.signalWarnText}>
              {fmtKm(status.estimatedMeters / 1000)} do total entraram por linha reta
              {status.distanceMeters > 0
                ? ` (${Math.round((status.estimatedMeters / status.distanceMeters) * 100)}%)`
                : ''}
              . E uma estimativa: nunca passa do real, mas ignora as curvas.
            </Text>
          </View>
        ) : null}

        {status.tripId ? (
          <Text style={styles.muted}>trecho {status.tripId.slice(0, 8)}</Text>
        ) : null}
      </Card>

      {status.lastError ? (
        <Card style={styles.errorCard}>
          <Text style={styles.errorText}>{status.lastError}</Text>
        </Card>
      ) : null}

      {/*
        Botao circular de gravar, no mesmo gesto do Strava: o GPS e o servico em
        primeiro plano so existem entre o play e o stop.
      */}
      <View style={styles.recordWrap}>
        <Pressable
          style={[styles.record, status.isRunning ? styles.recordOn : styles.recordOff]}
          onPress={toggleRecording}
          disabled={busy}
          testID="toggle-tracking"
          accessibilityRole="button"
          accessibilityLabel={status.isRunning ? 'Parar rastreamento' : 'Iniciar rastreamento'}
          accessibilityState={{ busy }}
        >
          {busy ? (
            <ActivityIndicator color={color.textOnAccent} />
          ) : (
            <Icon
              name={status.isRunning ? 'stop' : 'play'}
              size={38}
              color={color.textOnAccent}
            />
          )}
        </Pressable>
        <Text style={styles.recordCaption}>
          {status.isRunning
            ? 'Gravando. Toque para parar e salvar o trecho.'
            : 'GPS desligado. Toque para começar a gravar.'}
        </Text>
      </View>

      {isAndroid ? (
        <Card title="Permissões">
          {loadingPerms ? <Text style={styles.muted}>verificando...</Text> : null}

          {steps.map((step) => (
            <View key={step.key} style={styles.step}>
              <Text
                style={[styles.stepLabel, step.granted ? styles.ok : styles.nok]}
              >
                {step.granted ? 'OK  ' : 'FALTA'} {step.label}
              </Text>
              {!step.granted ? (
                <Text style={styles.muted}>{step.explanation}</Text>
              ) : null}
              {!step.granted && step.key === 'foreground' ? (
                <View style={styles.stepActions}>
                  <Button
                    label="Conceder"
                    compact
                    onPress={async () => {
                      await requestForeground();
                      await reloadPerms();
                    }}
                    accessibilityLabel={`Conceder permissão: ${step.label}`}
                  />
                </View>
              ) : null}
              {!step.granted && step.key === 'background' ? (
                <View style={styles.stepActions}>
                  <Button
                    label="Permitir sempre"
                    compact
                    onPress={async () => {
                      await requestBackground();
                      await reloadPerms();
                    }}
                    accessibilityLabel={`Permitir sempre: ${step.label}`}
                  />
                </View>
              ) : null}
              {!step.granted && step.key === 'services' ? (
                <View style={styles.stepActions}>
                  <Button
                    label="Abrir GPS"
                    compact
                    onPress={openLocationSettings}
                    accessibilityLabel="Abrir configurações de localização"
                  />
                </View>
              ) : null}
              {!step.granted && step.key === 'notifications' ? (
                <View style={styles.stepActions}>
                  <Button
                    label="Permitir"
                    compact
                    onPress={async () => {
                      await requestNotifications();
                      // O dialog do Android resolve depois; damos um instante e
                      // relemos o estado real em vez de assumir sucesso.
                      setTimeout(() => void reloadPerms(), 800);
                    }}
                    accessibilityLabel={`Permitir notificações: ${step.label}`}
                  />
                </View>
              ) : null}
              {step.key === 'battery' ? (
                <View style={styles.stepActions}>
                  <Button
                    label="Isentar o app"
                    compact
                    onPress={openBatteryOptimizationSettings}
                    accessibilityLabel="Abrir configurações de isentar app da otimização de bateria"
                  />
                </View>
              ) : null}
            </View>
          ))}

          {missing.length === 0 ? (
            <Text style={styles.ok}>Todas as permissões liberadas.</Text>
          ) : null}

          <Button
            label="Bateria: isentar o app (essencial no Samsung/Xiaomi)"
            variant="ghost"
            onPress={openBatteryOptimizationSettings}
          />
        </Card>
      ) : null}

      <Button label="Atualizar estado" variant="ghost" onPress={refresh} />
    </View>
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
  content: { gap: spacing.md },
  card: {
    backgroundColor: color.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  state: { fontSize: 13, fontWeight: '800', letterSpacing: 1.5, marginBottom: spacing.xs },
  stateOn: { color: color.good },
  stateOff: { color: color.textMuted },
  liveRow: { flexDirection: 'row', gap: spacing.lg },
  metric: { flex: 1, gap: 2 },
  metricLabel: { color: color.textMuted, fontSize: 12 },
  metricValue: { color: color.text, fontSize: 28, fontWeight: '800' },
  speedRow: {
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.border,
    alignItems: 'flex-start',
  },
  speedLabel: { color: color.textMuted, fontSize: 12 },
  speedValue: { color: color.text, fontSize: 44, fontWeight: '800', fontVariant: ['tabular-nums'] },
  speedHint: { color: color.textFaint, fontSize: 11 },
  meta: { color: color.textBody, fontSize: 13 },
  muted: { color: color.textMuted, fontSize: 12 },
  errorCard: { backgroundColor: color.surfaceBad, borderWidth: 1, borderColor: color.bad },
  errorText: { color: color.bad, fontSize: 13 },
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
  recordWrap: { alignItems: 'center', gap: spacing.md },
  record: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 4,
  },
  recordOff: { backgroundColor: color.surface, borderColor: color.recordIdle },
  recordOn: { backgroundColor: color.recordActive, borderColor: color.bad },
  recordCaption: { color: color.textMuted, fontSize: 13, textAlign: 'center' },
  step: { gap: spacing.xs, paddingVertical: spacing.sm },
  stepLabel: { fontSize: 13, fontWeight: '600' },
  ok: { color: color.good },
  nok: { color: color.warn },
  stepActions: { flexDirection: 'row', flexWrap: 'wrap' },
});