import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';

import TanqueTracking from '../../../modules/tanque-tracking';
import type { TripPoint, TripSummary } from '../../../modules/tanque-tracking';
import { ScreenScroll } from '../../components/ScreenScroll';
import SpeedChart from '../../components/SpeedChart';
import { color, spacing } from '../../theme';
import { fmtAvgSpeedKmh } from '../../fuel/format';
import { buildSpeedSeries, computeSpeedStats } from '../../tracking/speedStats';

function buildLeafletHtml(points: TripPoint[]): string {
  const coords = points.map((p) => [p.lat, p.lon]);
  const coordsJson = JSON.stringify(coords);
  const center = coords.length > 0 ? coords[Math.floor(coords.length / 2)] : [-23.55, -46.63];
  return `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <style>html,body,#map{height:100%;margin:0;padding:0;}</style>
</head>
<body>
  <div id="map"></div>
  <script>
    var map = L.map('map');
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap'
    }).addTo(map);
    var coords = ${coordsJson};
    if (coords.length > 0) {
      var latlngs = coords.map(function(c){ return [c[0], c[1]]; });
      var poly = L.polyline(latlngs, {color: 'blue', weight: 4}).addTo(map);
      map.fitBounds(poly.getBounds(), {padding: [20,20]});
      if (coords.length > 0) {
        L.marker(latlngs[0]).addTo(map).bindPopup('Início');
        L.marker(latlngs[latlngs.length-1]).addTo(map).bindPopup('Fim');
      }
    } else {
      map.setView([${center[0]}, ${center[1]}], 13);
    }
  </script>
</body>
</html>`;
}

export default function TripDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [points, setPoints] = useState<TripPoint[]>([]);
  const [trip, setTrip] = useState<TripSummary | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    Promise.all([
      TanqueTracking.getTripPoints(id),
      TanqueTracking.getTrips(200).then((trips) => trips.find((t) => t.id === id) ?? null),
    ])
      .then(([p, t]) => {
        setPoints(p);
        setTrip(t);
      })
      .catch(() => {
        setPoints([]);
        setTrip(null);
      })
      .finally(() => setLoading(false));
  }, [id]);

  const stats = useMemo(() => {
    if (!trip) return null;
    return computeSpeedStats(points, trip.distanceMeters, trip.startedAt, trip.endedAt);
  }, [points, trip]);

  const series = useMemo(() => buildSpeedSeries(points), [points]);

  const html = points.length > 0 ? buildLeafletHtml(points) : buildLeafletHtml([]);

  return (
    <ScreenScroll title="Detalhe do trecho" subtitle={id ? `ID: ${id.slice(0, 8)}…` : undefined}>
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator />
          <Text style={styles.muted}>Carregando pontos...</Text>
        </View>
      ) : points.length === 0 ? (
        <Text style={styles.muted}>Nenhum ponto registrado para este trecho.</Text>
      ) : (
        <>
          <Text style={styles.info}>{points.length} pontos • rota no mapa (OSM)</Text>
          {stats ? (
            <View style={styles.statsBox}>
              <Text style={styles.info}>Média geral (com paradas): {fmtAvgSpeedKmh(stats.avgOverallKmh)}</Text>
              <Text style={styles.info}>Média em movimento: {fmtAvgSpeedKmh(stats.avgMovingKmh)}</Text>
              <Text style={styles.info}>Mediana (em movimento): {fmtAvgSpeedKmh(stats.medianKmh)}</Text>
              <Text style={styles.info}>Máxima: {fmtAvgSpeedKmh(stats.maxKmh)}</Text>
            </View>
          ) : null}
          <SpeedChart
            points={series}
            avgOverallKmh={stats?.avgOverallKmh ?? null}
            medianKmh={stats?.medianKmh ?? null}
          />
          <View style={styles.mapWrap}>
            <WebView originWhitelist={['*']} source={{ html }} style={styles.map} />
          </View>
        </>
      )}
    </ScreenScroll>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', gap: spacing.sm, padding: spacing.lg },
  muted: { color: color.textMuted, fontSize: 13 },
  info: { color: color.textBody, fontSize: 13, marginBottom: spacing.xs },
  statsBox: { marginBottom: spacing.sm, gap: 2 },
  mapWrap: { height: 400, borderRadius: 8, overflow: 'hidden', marginTop: spacing.sm },
  map: { flex: 1 },
});