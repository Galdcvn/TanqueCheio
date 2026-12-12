import { useMemo } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';

import type { Dashboard } from '../fuel/types';
import { color, spacing } from '../theme';

/**
 * Medidor de combustivel em arco, no estilo painel de veículo.
 *
 * O arco vai de 180 graus (tanque vazio, a esquerda) a 0 graus (tanque cheio, a
 * direita). A agulha aponta para o nivel atual, o preenchimento acompanha a
 * agulha e o tracejado vermelho marca a zona de reserva, que e a unica
 * informacao que o usuario precisa ler antes de olhar o numero.
 *
 * Por que SVG e nao View com border-radius: um arco parcial nao sai de bordas
 * arredondadas sem cortar a View na mao, e um "anel" de segmentos deformaria o
 * tracado. Com Path o arco e um comando so.
 *
 * Os numeros aqui sao crus, ao contrario de `fuel/format.ts`, que ja anexa "~" e
 * a unidade: no centro do mostrador o "~" e o "L" ficariam duplicados com o
 * rotulo logo abaixo.
 */

/** Numero no formato pt-BR, sem unidade. */
function num(value: number, decimals: number): string {
  return value.toFixed(decimals).replace('.', ',');
}

function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.min(1, Math.max(0, n));
}

/** Angulo em graus para um nivel de 0 (vazio) a 1 (cheio). */
function angleFor(fraction: number): number {
  return 180 - clamp01(fraction) * 180;
}

/**
 * Converte (raio, angulo) em coordenadas do viewBox. O eixo Y do SVG cresce
 * para baixo, entao o seno e subtraido para o angulo de 90 graus apontar para
 * cima (meio do arco) em vez de para baixo.
 */
function pointOnArc(
  cx: number,
  cy: number,
  radius: number,
  degrees: number
): { x: number; y: number } {
  const rad = (degrees * Math.PI) / 180;
  return { x: cx + radius * Math.cos(rad), y: cy - radius * Math.sin(rad) };
}

/**
 * Path de um arco entre dois angulos. `largeArc` = 1 quando o vao passa de 180
 * graus, senao o SVG desenha o lado errado. `sweep` = 1 percorre no sentido
 * horario da tela, que e o caminho do arco subindo da esquerda para a direita.
 */
function arcPath(
  cx: number,
  cy: number,
  radius: number,
  fromDeg: number,
  toDeg: number
): string {
  const start = pointOnArc(cx, cy, radius, fromDeg);
  const end = pointOnArc(cx, cy, radius, toDeg);
  const largeArc = Math.abs(fromDeg - toDeg) > 180 ? 1 : 0;
  return `M ${start.x} ${start.y} A ${radius} ${radius} 0 ${largeArc} 1 ${end.x} ${end.y}`;
}

const BASE = 216;
const MAX_SIZE = 260;
const MIN_SIZE = 160;
/** Padding somado da rota (`spacing.lg` x2) e do cartao que envolve o medidor. */
const SIDE_PADDING = 64;
const TICKS = [0, 0.25, 0.5, 0.75, 1];

type Tone = 'good' | 'warn' | 'bad';

type Props = {
  dashboard: Dashboard;
  capacityLiters: number;
  reserveLiters: number;
  /** Tamanho fixo (px). Quando omitido, calcula pela largura da tela. */
  size?: number;
};

export default function FuelGauge({ dashboard, capacityLiters, reserveLiters, size: sizeProp }: Props) {
  const { width } = useWindowDimensions();

  /**
   * O medidor era um `SIZE = 216` fixo, o que estourava a largura em telas
   * estreitas e deixava um circulo pequeno no meio de um tablet. Tudo aqui e
   * uma fracao de `BASE`, entao a escala muda sem alterar as proporcoes.
   */
  const size = sizeProp ?? Math.min(MAX_SIZE, Math.max(MIN_SIZE, width - SIDE_PADDING));
  const k = size / BASE;
  const CX = size / 2;
  const CY = size / 2;
  const RADIUS = 84 * k;
  const STROKE = 15 * k;

  const { needleAngle, reserveFraction, tone } = useMemo(() => {
    const cap = capacityLiters > 0 ? capacityLiters : 1;
    const f = clamp01(dashboard.litersRemaining / cap);
    // A anotacao e necessaria: sem ela o literal vira `string` e o `stateLabel`
    // deixa de casar com a uniao de tres valores.
    const t: Tone = dashboard.isEmpty ? 'bad' : dashboard.isReserve ? 'warn' : 'good';
    return {
      needleAngle: angleFor(f),
      reserveFraction: clamp01(reserveLiters / cap),
      tone: t,
    };
  }, [capacityLiters, dashboard, reserveLiters]);

  const toneColor =
    tone === 'bad' ? color.bad : tone === 'warn' ? color.warn : color.good;

  const needleOuter = pointOnArc(CX, CY, RADIUS - STROKE / 2 - 3 * k, needleAngle);
  const needleInner = pointOnArc(CX, CY, 15 * k, needleAngle);

  return (
    <View style={styles.wrap}>
      <View
        style={[styles.gaugeBox, { width: size, height: size }]}
        accessible
        accessibilityRole="image"
        accessibilityLabel={`Tanque com ${num(dashboard.litersRemaining, 1)} litros, autonomia de ${num(
          dashboard.rangeKm,
          0
        )} km. ${stateLabel(tone)}.`}
      >
        <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          {/* Trilho vazio: fundo do arco. */}
          <Path
            d={arcPath(CX, CY, RADIUS, 180, 0)}
            stroke={color.gaugeTrack}
            strokeWidth={STROKE}
            strokeLinecap="round"
            fill="none"
          />

          {/* Preenchimento do nivel atual, na cor do estado do tanque. */}
          <Path
            d={arcPath(CX, CY, RADIUS, 180, needleAngle)}
            stroke={toneColor}
            strokeWidth={STROKE}
            strokeLinecap="round"
            fill="none"
          />

          {/* Limite da reserva, um fio vermelho por fora do arco. */}
          {reserveFraction > 0 && reserveFraction < 1 ? (
            <>
              <Line
                x1={pointOnArc(CX, CY, RADIUS + STROKE / 2 + 4 * k, angleFor(reserveFraction)).x}
                y1={pointOnArc(CX, CY, RADIUS + STROKE / 2 + 4 * k, angleFor(reserveFraction)).y}
                x2={pointOnArc(CX, CY, RADIUS + STROKE / 2 + 12 * k, angleFor(reserveFraction)).x}
                y2={pointOnArc(CX, CY, RADIUS + STROKE / 2 + 12 * k, angleFor(reserveFraction)).y}
                stroke={color.gaugeReserve}
                strokeWidth={3 * k}
                strokeLinecap="round"
              />
            </>
          ) : null}

          {/* Marcas de 0 a cheio. */}
          {TICKS.map((t) => {
            const inner = pointOnArc(CX, CY, RADIUS - STROKE / 2 - 2 * k, angleFor(t));
            const outer = pointOnArc(CX, CY, RADIUS - STROKE / 2 - 8 * k, angleFor(t));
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

          {/* Agulha e pino. */}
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

        {/* Leitura no centro do arco: o numero que o usuario procura. */}
        <View style={styles.center} pointerEvents="none">
          <Text style={[styles.liters, { color: toneColor, fontSize: 32 * k }]}>
            {num(dashboard.litersRemaining, 1)}
          </Text>
          <Text style={[styles.unit, { fontSize: 11 * k }]}>litros</Text>
          <Text style={[styles.range, { fontSize: 13 * k }]}>~{num(dashboard.rangeKm, 0)} km</Text>
        </View>
      </View>

      {/*
        O rodape repete o estado em texto porque a cor do arco nao distingue
        "vazio" de "reserva" para quem nao distingue verde de vermelho. O
        percentual cheio e o consumo NAO aparecem aqui: o primeiro e o proprio
        medidor, e o segundo ja e uma metrica do painel logo abaixo.
      */}
      <View style={styles.footer}>
        <Text style={[styles.state, { color: toneColor }]}>{stateLabel(tone)}</Text>
        <Text style={styles.hint}>
          reserva em ~{num(reserveLiters, 1)} L • tanque ~{num(capacityLiters, 1)} L
        </Text>
      </View>
    </View>
  );
}

function stateLabel(tone: Tone): string {
  if (tone === 'bad') return 'Tanque estimado vazio';
  if (tone === 'warn') return 'Na reserva, abasteca';
  return 'Nível saudável';
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: spacing.sm },
  gaugeBox: { alignItems: 'center', justifyContent: 'center' },
  center: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  liters: { fontSize: 32, fontWeight: '800' },
  unit: { color: color.textMuted, fontSize: 11, marginTop: -2 },
  range: { color: color.textBody, fontSize: 13, fontWeight: '700', marginTop: 6 },
  footer: { alignItems: 'center', gap: 2 },
  state: { fontSize: 15, fontWeight: '700' },
  hint: { color: color.textMuted, fontSize: 12 },
});
