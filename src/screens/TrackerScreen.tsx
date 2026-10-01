import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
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
import { useTracking } from '../tracking/useTracking';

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
    const unsub = setInterval(() => {
      void reloadPerms();
    }, 2000);
    return () => clearInterval(unsub);
  }, [reloadPerms]);

  const km = status.distanceMeters / 1000;
  const missing = steps.filter((s) => !s.granted);

  // Sem ScrollView aqui: cada rota ja rola dentro de <ScreenScroll>, e dois
  // ScrollViews na mesma direcao aninhados fazem o de dentro nao rolar.
  return (
    <View style={styles.content} testID="tracker-screen">
      <View style={styles.card}>
        <Text
          style={[
            styles.state,
            status.isRunning ? styles.stateOn : styles.stateOff,
          ]}
        >
          {status.isRunning ? 'RASTREANDO' : 'PARADO'}
        </Text>

        <View style={styles.liveRow}>
          <Metric label="Km nesta viagem" value={`${km.toFixed(3).replace('.', ',')} km`} />
          <Metric label="Tempo" value={timer} />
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
        {status.tripId ? (
          <Text style={styles.muted}>trecho {status.tripId.slice(0, 8)}</Text>
        ) : null}
      </View>

      {status.lastError ? (
        <View style={[styles.card, styles.errorCard]}>
          <Text style={styles.errorText}>{status.lastError}</Text>
        </View>
      ) : null}

      <Pressable
        style={[
          styles.button,
          status.isRunning ? styles.buttonStop : styles.buttonStart,
        ]}
        onPress={async () => {
          if (status.isRunning) await stop();
          else await start();
        }}
        disabled={busy}
        testID="toggle-tracking"
      >
        {busy ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.buttonText}>
            {status.isRunning ? 'Parar rastreamento' : 'Iniciar rastreamento'}
          </Text>
        )}
      </Pressable>

      {isAndroid ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Permissoes</Text>
          {loadingPerms ? (
            <Text style={styles.muted}>verificando...</Text>
          ) : null}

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
                <Pressable
                  style={styles.smallButton}
                  onPress={async () => {
                    await requestForeground();
                    await reloadPerms();
                  }}
                >
                  <Text style={styles.smallButtonText}>Conceder</Text>
                </Pressable>
              ) : null}
              {!step.granted && step.key === 'background' ? (
                <Pressable
                  style={styles.smallButton}
                  onPress={async () => {
                    await requestBackground();
                    await reloadPerms();
                  }}
                >
                  <Text style={styles.smallButtonText}>Permitir sempre</Text>
                </Pressable>
              ) : null}
              {!step.granted && step.key === 'services' ? (
                <Pressable
                  style={styles.smallButton}
                  onPress={openLocationSettings}
                >
                  <Text style={styles.smallButtonText}>Abrir GPS</Text>
                </Pressable>
              ) : null}
              {!step.granted && step.key === 'notifications' ? (
                <Pressable
                  style={styles.smallButton}
                  onPress={async () => {
                    await requestNotifications();
                    // O dialog do Android resolve depois; damos um instante e
                    // relemos o estado real em vez de assumir sucesso.
                    setTimeout(() => void reloadPerms(), 800);
                  }}
                >
                  <Text style={styles.smallButtonText}>Permitir</Text>
                </Pressable>
              ) : null}
              {step.key === 'battery' ? (
                <Pressable
                  style={styles.smallButton}
                  onPress={openBatteryOptimizationSettings}
                >
                  <Text style={styles.smallButtonText}>Isentar o app</Text>
                </Pressable>
              ) : null}
            </View>
          ))}

          {missing.length === 0 ? (
            <Text style={styles.ok}>Todas as permissoes liberadas.</Text>
          ) : null}

          <Pressable
            style={styles.ghostButton}
            onPress={openBatteryOptimizationSettings}
          >
            <Text style={styles.ghostButtonText}>
              Bateria: isentar o app (essencial no Samsung/Xiaomi)
            </Text>
          </Pressable>
        </View>
      ) : null}

      <Pressable style={styles.ghostButton} onPress={refresh}>
        <Text style={styles.ghostButtonText}>Atualizar estado</Text>
      </Pressable>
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
  content: { gap: 14 },
  card: {
    backgroundColor: '#181b22',
    borderRadius: 14,
    padding: 16,
    gap: 6,
  },
  cardTitle: { color: '#f5f7fa', fontSize: 16, fontWeight: '600' },
  state: { fontSize: 13, fontWeight: '800', letterSpacing: 1.5, marginBottom: 4 },
  stateOn: { color: '#4ade80' },
  stateOff: { color: '#94a3b8' },
  liveRow: { flexDirection: 'row', gap: 16 },
  metric: { flex: 1, gap: 2 },
  metricLabel: { color: '#8b93a1', fontSize: 12 },
  metricValue: { color: '#f5f7fa', fontSize: 28, fontWeight: '800' },
  meta: { color: '#c3c9d4', fontSize: 13 },
  muted: { color: '#8b93a1', fontSize: 12 },
  errorCard: { backgroundColor: '#3b1d1d', borderColor: '#ef4444' },
  errorText: { color: '#fecaca', fontSize: 13 },
  button: {
    height: 54,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonStart: { backgroundColor: '#16a34a' },
  buttonStop: { backgroundColor: '#dc2626' },
  buttonText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  step: { gap: 4, paddingVertical: 6 },
  stepLabel: { fontSize: 13, fontWeight: '600' },
  ok: { color: '#4ade80' },
  nok: { color: '#fbbf24' },
  smallButton: {
    alignSelf: 'flex-start',
    backgroundColor: '#2563eb',
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  smallButtonText: { color: '#fff', fontWeight: '600', fontSize: 12 },
  ghostButton: {
    borderWidth: 1,
    borderColor: '#333947',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  ghostButtonText: { color: '#c3c9d4', fontSize: 13, fontWeight: '600' },
});