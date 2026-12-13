import type { ReactNode } from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

/**
 * Icones do app desenhados como Path, nao como glifo de Text.
 *
 * Os glifos Unicode (`▤ ◎ ⚖ ⛁ ≡`) que estavam antes dependiam da fonte do
 * sistema: o mesmo codepoint renderizava de um jeito no Android, de outro no
 * iOS e de outro no Web, e nenhum deles parecia o que o nome sugeria. Como Path
 * o desenho e identico em toda plataforma e usa a mesma paleta do tema.
 *
 * Todos os paths vivem num viewBox 24x24 e sao tracejados com 1.8. `play` e
 * `stop` sao preenchidos porque representam uma acao, nao um estado. Todos sao
 * `accessible={false}`: o desenho e decorativo, e quem nomeia o controle e o
 * rotulo do botao ou da aba — deixar o SVG como no de foco faria o TalkBack
 * anunciar "image" antes do texto util.
 */

export type IconName =
  | 'dashboard'
  | 'radar'
  | 'tune'
  | 'route'
  | 'list'
  | 'fuel'
  | 'car'
  | 'menu'
  | 'play'
  | 'stop'
  | 'close'
  | 'backup';

type Draw = (color: string) => ReactNode;

export function Icon({ name, size = 24, color }: { name: IconName; size?: number; color: string }) {
  const shape = shapes[name];
  const box = { width: size, height: size, viewBox: '0 0 24 24', accessible: false };

  return shape.solid ? (
    <Svg {...box} fill={color}>
      {shape.draw(color)}
    </Svg>
  ) : (
    <Svg
      {...box}
      fill="none"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {shape.draw(color)}
    </Svg>
  );
}

const shapes: Record<IconName, { solid?: boolean; draw: Draw }> = {
  dashboard: {
    draw: () => (
      <>
        <Path d="M3.5 16.5a8.5 8.5 0 0 1 17 0" />
        <Path d="M12 16.5 16.5 11" />
        <Path d="M3 20.5h18" />
      </>
    ),
  },
  radar: {
    draw: () => (
      <>
        <Circle cx={12} cy={12} r={8} />
        <Circle cx={12} cy={12} r={2.4} />
        <Path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
      </>
    ),
  },
  tune: {
    draw: (color) => (
      <>
        <Path d="M4 7h16M4 12h16M4 17h16" />
        <Circle cx={9} cy={7} r={2.1} fill={color} stroke="none" />
        <Circle cx={15.5} cy={12} r={2.1} fill={color} stroke="none" />
        <Circle cx={7.5} cy={17} r={2.1} fill={color} stroke="none" />
      </>
    ),
  },
  route: {
    draw: () => (
      <>
        <Path d="M5 19c5 0 4.5-5.5 7.5-5.5S17 9 19 9" />
        <Circle cx={5} cy={19} r={2.2} />
        <Circle cx={19} cy={9} r={2.2} />
      </>
    ),
  },
  list: {
    draw: (color) => (
      <>
        <Path d="M9 6h11M9 12h11M9 18h11" />
        <Circle cx={4.5} cy={6} r={1.4} fill={color} stroke="none" />
        <Circle cx={4.5} cy={12} r={1.4} fill={color} stroke="none" />
        <Circle cx={4.5} cy={18} r={1.4} fill={color} stroke="none" />
      </>
    ),
  },
  fuel: {
    draw: () => (
      <>
        <Path d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16" />
        <Path d="M4 11h10" />
        <Path d="M14 8h2a2 2 0 0 1 2 2v7a1.6 1.6 0 0 0 3.2 0V9.5L18.5 7" />
      </>
    ),
  },
  car: {
    draw: (color) => (
      <>
        <Path d="M4.5 16 6.2 9.4A2 2 0 0 1 8.1 8h7.8a2 2 0 0 1 1.9 1.4L19.5 16" />
        <Path d="M3.5 16h17v3.2a.8.8 0 0 1-.8.8h-1.4a.8.8 0 0 1-.8-.8V18H8.5v1.2a.8.8 0 0 1-.8.8H6.3a.8.8 0 0 1-.8-.8V16" />
        <Circle cx={7.5} cy={18.6} r={0.7} fill={color} stroke="none" />
        <Circle cx={16.5} cy={18.6} r={0.7} fill={color} stroke="none" />
      </>
    ),
  },
  menu: {
    draw: () => <Path d="M4 7h16M4 12h16M4 17h16" />,
  },
  play: {
    solid: true,
    draw: () => <Path d="M8 5.2 18.5 12 8 18.8z" />,
  },
  stop: {
    solid: true,
    draw: () => <Rect x={6.2} y={6.2} width={11.6} height={11.6} rx={2.4} />,
  },
  close: {
    draw: () => <Path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />,
  },
  backup: {
    draw: () => <Path d="M8 2v4h8V2M13 20h-6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v8z" />,
  },
};