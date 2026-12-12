import type { TripPoint } from '../../modules/tanque-tracking';

export type SpeedStats = {
  /** Distância / tempo total do trecho (inclui paradas). */
  avgOverallKmh: number | null;
  /** Distância / tempo em movimento (speed > limiar). */
  avgMovingKmh: number | null;
  /** Mediana da velocidade instantânea em movimento (GPS). */
  medianKmh: number | null;
  /** Máxima velocidade instantânea (GPS). */
  maxKmh: number | null;
};

const MOVING_MPS = 1.5; // ~5.4 km/h

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export function computeSpeedStats(
  points: TripPoint[],
  totalDistanceMeters: number,
  startedAt: number | null,
  endedAt: number | null
): SpeedStats {
  const durationHours =
    startedAt != null && endedAt != null && endedAt > startedAt
      ? (endedAt - startedAt) / 3_600_000
      : null;
  const avgOverallKmh =
    durationHours != null && durationHours > 0 ? (totalDistanceMeters / 1000) / durationHours : null;

  const speedsMps = points
    .map((p) => p.speed)
    .filter((s): s is number => s != null && Number.isFinite(s) && s >= 0);

  const moving = speedsMps.filter((s) => s > MOVING_MPS);
  const maxMps = speedsMps.length > 0 ? Math.max(...speedsMps) : null;

  // Tempo em movimento estimado por intervalos entre pontos consecutivos.
  let movingMs = 0;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const cur = points[i];
    const dt = cur.timestamp - prev.timestamp;
    if (!Number.isFinite(dt) || dt <= 0 || dt > 60_000) continue;
    const s = cur.speed ?? prev.speed;
    if (s != null && Number.isFinite(s) && s > MOVING_MPS) movingMs += dt;
  }
  const movingHours = movingMs > 0 ? movingMs / 3_600_000 : null;
  // Se não deu para estimar por tempo, usa mediana de moving speeds como proxy? No, better null.
  const avgMovingKmh =
    movingHours != null && movingHours > 0
      ? (totalDistanceMeters / 1000) / movingHours
      : moving.length > 0
        ? (moving.reduce((a, b) => a + b, 0) / moving.length) * 3.6
        : null;

  const medMps = median(moving.length > 0 ? moving : speedsMps);

  return {
    avgOverallKmh,
    avgMovingKmh,
    medianKmh: medMps != null ? medMps * 3.6 : null,
    maxKmh: maxMps != null ? maxMps * 3.6 : null,
  };
}

export type SpeedSeriesPoint = { t: number; kmh: number };

export function buildSpeedSeries(points: TripPoint[]): SpeedSeriesPoint[] {
  return points
    .filter((p) => p.speed != null && Number.isFinite(p.speed) && p.speed >= 0)
    .map((p) => ({ t: p.timestamp, kmh: (p.speed as number) * 3.6 }))
    .sort((a, b) => a.t - b.t);
}
