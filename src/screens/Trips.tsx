import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import TanqueTracking from '../../modules/tanque-tracking';
import type { TrackingStats, TripSummary } from '../../modules/tanque-tracking';
import { color, radius, spacing } from '../theme';

function formatWhen(epochMs: number): string {
  const d = new Date(epochMs);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm} ${hh}:${min}`;
}

export type TripsProps = {
  /**
   * Muda a cada ponto/estado para forcar releitura do banco. Opcional: quando
   * ausente, a tela recarrega sozinha ao receber foco e ao voltar do app.
   */
  reloadToken?: number;
};

export default function Trips({ reloadToken }: TripsProps = {}) {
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

  // Ao abrir a aba, ou ao voltar de outro ponto do app, o trecho provavelmente
  // mudou: a leitura do banco acontece na entrada, nao so no primeiro mount.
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
          <View key={t.id} style={styles.row}>
            <Text style={styles.rowMain}>
              {(t.distanceMeters / 1000).toFixed(2).replace('.', ',')} km
            </Text>
            <Text style={styles.rowSub}>
              {formatWhen(t.startedAt)}
              {t.endedAt == null ? ' • em aberto' : ''}
              {' • '}
              {t.acceptedPoints}aceitos/{t.rejectedPoints}rejeitados
            </Text>
          </View>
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
});