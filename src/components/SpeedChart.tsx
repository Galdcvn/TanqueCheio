import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Line, Path, Polyline, Text as SvgText } from 'react-native-svg';

import type { SpeedSeriesPoint } from '../tracking/speedStats';
import { color, spacing } from '../theme';

type Props = {
  points: SpeedSeriesPoint[];
  /** Linhas de referência (km/h). */
  avgOverallKmh?: number | null;
  avgMovingKmh?: number | null;
  medianKmh?: number | null;
};

function fmt(n: number): string {
  return String(Math.round(n));
}

export default function SpeedChart({ points, avgOverallKmh, avgMovingKmh, medianKmh }: Props) {
  const W = 320;
  const H = 160;
  const padL = 32;
  const padR = 8;
  const padT = 10;
  const padB = 20;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;

  const model = useMemo(() => {
    if (points.length < 2) return null;
    const t0 = points[0].t;
    const t1 = points[points.length - 1].t;
    const dt = Math.max(1, t1 - t0);
    const maxKmh = Math.max(20, ...points.map((p) => p.kmh), avgOverallKmh ?? 0, avgMovingKmh ?? 0);
    const yMax = Math.ceil(maxKmh / 20) * 20;
    const x = (t: number) => padL + ((t - t0) / dt) * innerW;
    const y = (kmh: number) => padT + innerH - (Math.max(0, kmh) / yMax) * innerH;
    const pts = points.map((p) => `${x(p.t).toFixed(1)},${y(p.kmh).toFixed(1)}`).join(' ');
    // area
    const area = `M ${x(points[0].t).toFixed(1)} ${y(0).toFixed(1)} L ` +
      points.map((p) => `${x(p.t).toFixed(1)} ${y(p.kmh).toFixed(1)}`).join(' L ') +
      ` L ${x(points[points.length - 1].t).toFixed(1)} ${y(0).toFixed(1)} Z`;
    const yTicks = [0, yMax / 2, yMax];
    return { x, y, pts, area, yMax, yTicks };
  }, [points, innerW, innerH, padL, padT, avgOverallKmh, avgMovingKmh]);

  if (!model) {
    return <Text style={styles.empty}>Sem dados de velocidade suficientes para o gráfico.</Text>;
  }

  const refLine = (kmh: number | null | undefined, stroke: string, dash?: string) => {
    if (kmh == null || !Number.isFinite(kmh)) return null;
    const yy = model.y(kmh);
    if (yy < padT || yy > padT + innerH) return null;
    return <Line x1={padL} y1={yy} x2={W - padR} y2={yy} stroke={stroke} strokeWidth={1} strokeDasharray={dash} />;
  };

  return (
    <View style={styles.wrap}>
      <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
        {model.yTicks.map((v) => (
          <Line key={v} x1={padL} y1={model.y(v)} x2={W - padR} y2={model.y(v)} stroke={color.border} strokeWidth={1} />
        ))}
        {model.yTicks.map((v) => (
          <SvgText key={`t${v}`} x={padL - 4} y={model.y(v) + 3} fontSize="9" fill={color.textMuted} textAnchor="end">
            {fmt(v)}
          </SvgText>
        ))}
        <Path d={model.area} fill={color.info} opacity={0.12} />
        <Polyline points={model.pts} fill="none" stroke={color.info} strokeWidth={1.8} />
        {refLine(avgOverallKmh, color.warn, '4 3')}
        {refLine(medianKmh, color.good, '3 3')}
      </Svg>
      <View style={styles.legend}>
        <Legend color={color.info} label="velocidade" />
        {avgOverallKmh != null ? <Legend color={color.warn} label={`média geral ${fmt(avgOverallKmh)} km/h`} dashed /> : null}
        {medianKmh != null ? <Legend color={color.good} label={`mediana ${fmt(medianKmh)} km/h`} dashed /> : null}
      </View>
      <Text style={styles.axis}>km/h ao longo do trecho</Text>
    </View>
  );
}

function Legend({ color: c, label, dashed }: { color: string; label: string; dashed?: boolean }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendLine, { backgroundColor: c, opacity: dashed ? 0.9 : 1 }]} />
      <Text style={styles.legendText}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs, marginTop: spacing.sm },
  empty: { color: color.textMuted, fontSize: 12, marginTop: spacing.sm },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendLine: { width: 14, height: 2, borderRadius: 1 },
  legendText: { color: color.textMuted, fontSize: 11 },
  axis: { color: color.textMuted, fontSize: 10 },
});
