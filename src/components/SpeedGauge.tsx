import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';

import { color, spacing } from '../theme';

/**
 * Velocímetro em arco (0–160 km/h), no mesmo estilo visual do FuelGauge.
 *
 * Mostra a velocidade instantânea do GPS. Quando não há leitura (parado/sem
 * sinal), fica em "parado": agulha em 0 e valor 0.
 *
 * Sem zona de reserva/vermelha (diferente do combustível): cor neutra.
 */

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

function num(value: number, decimals: number): string {
  return value.toFixed(decimals).replace('.', ',');
}

function angleFor(fraction: number): number {
  return 180 - clamp(fraction, 0, 1) * 180;
}

function pointOnArc(cx: number, cy: number, radius: number, degrees: number): { x: number; y: number } {
  const rad = (degrees * Math.PI) / 180;
  return { x: cx + radius * Math.cos(rad), y: cy - radius * Math.sin(rad) };
}

function arcPath(cx: number, cy: number, radius: number, fromDeg: number, toDeg: number): string {
  const start = pointOnArc(cx, cy, radius, fromDeg);
  const end = pointOnArc(cx, cy, radius, toDeg);
  const largeArc = Math.abs(fromDeg - toDeg) > 180 ? 1 : 0;
  return `M ${start.x} ${start.y} A ${radius} ${radius} 0 ${largeArc} 1 ${end.x} ${end.y}`;
}

const BASE = 216;
const MAX_KMH = 160;
const TICKS = [0, 40, 80, 120, 160];

type Props = {
  /** Velocidade em m/s (do tracking). null/undefined = parado/sem leitura. */
  speedMps?: number | null;
  /** Tamanho do mostrador (px). Default 216 (igual ao fuel). */
  size?: number;
};

export default function SpeedGauge({ speedMps, size = BASE }: Props) {
  const k = size / BASE;
  const CX = size / 2;
  const CY = size / 2;
  const RADIUS = 84 * k;
  const STROKE = 15 * k;

  const { kmh, needleAngle } = useMemo(() => {
    const raw = speedMps != null && Number.isFinite(speedMps) && speedMps >= 0 ? speedMps * 3.6 : 0;
    const clamped = clamp(raw, 0, MAX_KMH);
    return { kmh: raw, needleAngle: angleFor(clamped / MAX_KMH) };
  }, [speedMps]);

  const toneColor = color.info;

  const needleOuter = pointOnArc(CX, CY, RADIUS - STROKE / 2 - 3 * k, needleAngle);
  const needleInner = pointOnArc(CX, CY, 15 * k, needleAngle);
  const display = kmh > 0 && Number.isFinite(kmh) ? num(Math.min(kmh, 999), 0) : '0';

  return (
    <View style={styles.wrap}>
      <View
        style={[styles.gaugeBox, { width: size, height: size }]}
        accessible
        accessibilityRole="image"
        accessibilityLabel={`Velocidade ${display} quilômetros por hora`}
      >
        <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <Path
            d={arcPath(CX, CY, RADIUS, 180, 0)}
            stroke={color.gaugeTrack}
            strokeWidth={STROKE}
            strokeLinecap="round"
            fill="none"
          />

          <Path
            d={arcPath(CX, CY, RADIUS, 180, needleAngle)}
            stroke={toneColor}
            strokeWidth={STROKE}
            strokeLinecap="round"
            fill="none"
          />

          {TICKS.map((t) => {
            const a = angleFor(t / MAX_KMH);
            const inner = pointOnArc(CX, CY, RADIUS - STROKE / 2 - 2 * k, a);
            const outer = pointOnArc(CX, CY, RADIUS - STROKE / 2 - 8 * k, a);
            return (
              <Line
                key={t}
                x1={inner.x}
                y1={inner.y}
                x2={outer.x}
                y2={outer.y}
                stroke={color.gaugeTick}
                strokeWidth={2 * k}
                strokeLinecap="round"
              />
            );
          })}

          <Line
            x1={needleInner.x}
            y1={needleInner.y}
            x2={needleOuter.x}
            y2={needleOuter.y}
            stroke={toneColor}
            strokeWidth={4 * k}
            strokeLinecap="round"
          />
          <Circle cx={CX} cy={CY} r={9 * k} fill={toneColor} />
          <Circle cx={CX} cy={CY} r={3.5 * k} fill={color.bg} />
        </Svg>

        <View style={styles.center} pointerEvents="none">
          <Text style={[styles.value, { color: toneColor, fontSize: 32 * k }]}>{display}</Text>
          <Text style={[styles.unit, { fontSize: 11 * k }]}>km/h</Text>
          <Text style={[styles.range, { fontSize: 13 * k }]}>0–160</Text>
        </View>
      </View>

      <View style={styles.footer}>
        <Text style={[styles.state, { color: toneColor }]}>Velocidade</Text>
        <Text style={styles.hint}>tempo real (GPS)</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: spacing.sm },
  gaugeBox: { alignItems: 'center', justifyContent: 'center' },
  center: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  value: { fontSize: 32, fontWeight: '800' },
  unit: { color: color.textMuted, fontSize: 11, marginTop: -2 },
  range: { color: color.textBody, fontSize: 13, fontWeight: '700', marginTop: 6 },
  footer: { alignItems: 'center', gap: 2 },
  state: { fontSize: 15, fontWeight: '700' },
  hint: { color: color.textMuted, fontSize: 12 },
});
