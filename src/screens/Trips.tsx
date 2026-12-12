import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import TanqueTracking from '../../modules/tanque-tracking';
import type { TrackingStats, TripSummary } from '../../modules/tanque-tracking';
import { color, radius, spacing } from '../theme';
import { fmtAvgSpeedKmh } from '../fuel/format';

function formatWhen(epochMs: number): string {
  const d = new Date(epochMs);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm} ${hh}:${min}`;
}

function avgOverallKmh(t: TripSummary): number | null {
  if (t.endedAt == null) return null;
  const hours = (t.endedAt - t.startedAt) / 3_600_000;
  if (hours <= 0) return null;
  return (t.distanceMeters / 1000) / hours;
}

export type TripsProps = {
  /**
   * Muda a cada ponto/estado para forcar releitura do banco. Opcional: quando
   * ausente, a tela recarrega sozinha ao receber foco e ao voltar do app.
   */
  reloadToken?: number;
};

export default function Trips({ reloadToken }: TripsProps = {}) {
  const router = useRouter();
  const [trips, setTrips] = useState<TripSummary[]>([]);
  const [stats, setStats] = useState<TrackingStats | null>(null);

  const load = useCallback(async () => {
    const [t, s] = await Promise.all([
      TanqueTracking.getTrips(20),
      TanqueTracking.getStats(),
    ]);
    setTrips(t);
    setStats(s);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  useEffect(() => {
    if (reloadToken == null) return;
    void load();
  }, [load, reloadToken]);

  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Histórico de trechos</Text>

      {stats ? (
        <>
          <Text style={styles.stats}>
            GPS: {(stats.gpsDistanceMeters / 1000).toFixed(1).replace('.', ',')} km
            {' • '}
            {stats.pointsStored} pontos gravados
          </Text>
          <Text style={styles.stats}>
            Somado ao manual: {((stats.manualDistanceMeters ?? 0) / 1000)
              .toFixed(1)
              .replace('.', ',')}{' '}
            km
          </Text>
          <Text style={styles.stats}>
            Odômetro total do app:{' '}
            {(stats.totalDistanceMeters / 1000).toFixed(1).replace('.', ',')} km
          </Text>
        </>
      ) : null}

      {trips.length === 0 ? (
        <Text style={styles.muted}>Nenhum trecho ainda. Inicie o rastreamento.</Text>
      ) : (
        trips.map((t) => (
          <Pressable key={t.id} style={styles.row} onPress={() => router.push(`/trip/${t.id}`)}>
            <Text style={styles.rowMain}>
              {(t.distanceMeters / 1000).toFixed(2).replace('.', ',')} km
            </Text>
            <Text style={styles.rowSub}>
              {formatWhen(t.startedAt)}
              {t.endedAt == null ? ' • em aberto' : ''}
              {' • '}
              {t.acceptedPoints}aceitos/{t.rejectedPoints}rejeitados
            </Text>
            {avgOverallKmh(t) != null ? (
              <Text style={styles.rowSub}>Média geral: {fmtAvgSpeedKmh(avgOverallKmh(t))}</Text>
            ) : null}
            {t.gapEvents > 0 ? (
              <Text style={styles.rowWarn}>
                {t.gapEvents} {t.gapEvents === 1 ? 'buraco' : 'buracos'} de sinal •{' '}
                {(t.estimatedMeters / 1000).toFixed(1).replace('.', ',')} km
                {t.distanceMeters > 0
                  ? ` (${Math.round((t.estimatedMeters / t.distanceMeters) * 100)}%) estimados`
                  : ' estimados'}
              </Text>
            ) : null}
          </Pressable>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: color.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  cardTitle: { color: color.text, fontSize: 16, fontWeight: '600' },
  stats: { color: color.textMuted, fontSize: 12 },
  muted: { color: color.textMuted, fontSize: 13 },
  row: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.border,
    paddingTop: spacing.sm,
    marginTop: spacing.xs,
  },
  rowMain: { color: color.text, fontSize: 15, fontWeight: '600' },
  rowSub: { color: color.textMuted, fontSize: 12 },
  rowWarn: { color: color.warn, fontSize: 12 },
});