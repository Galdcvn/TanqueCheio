/**
 * Tokens de visual do app.
 *
 * Antes desta pasta cada tela repetia seus proprios literais hex, e as cores de
 * estado divergiam de um arquivo para o outro (`#4ade80` e `#22c55e` para o
 * mesmo "verde de ok"). Trocar a identidade visual exigia caçar dezenas de
 * literais. Aqui a cor e escolhida por papel, nao por aparencia.
 *
 * Regra: nenhuma tela escreve mais um `#rrggbb`. Se faltar um papel, ele entra
 * aqui.
 */

export const color = {
  /** Fundo da tela, tras de tudo. */
  bg: '#0f1115',
  /** Cartoes e paineis. */
  surface: '#181b22',
  /** Superficie um nivel acima, para acoes dentro de um cartao. */
  surfaceAlt: '#1f2937',
  /** Fundo de campo de formulario. */
  input: '#0f1115',

  /** Titulos e numeros em destaque. */
  text: '#f5f7fa',
  /** Texto de corpo de leitura. */
  textBody: '#e5e7eb',
  /** Legendas e rótulos de seção. */
  textMuted: '#8b93a1',
  /** Placeholder e texto terciario. */
  textFaint: '#6b7280',
  /** Sobre fundo de acao. */
  textOnAccent: '#ffffff',

  /** Divisao sutil entre itens de lista. */
  border: '#2a2f3a',
  /** Contorno de botao secundario. */
  borderStrong: '#374151',

  /** Acao principal. */
  accent: '#2563eb',
  /** Fundo de chip selecionado. */
  accentSoft: '#1e2f4a',
  /** Link ou detalhe informativo. */
  info: '#93c5fd',

  /** Tanque saudavel. */
  good: '#4ade80',
  /** Reserva: nivel baixo mas ainda seguro. */
  warn: '#fbbf24',
  /** Sem combustivel, ou erro. */
  bad: '#f87171',
  /** Fundo de aviso. */
  surfaceWarn: '#3a2f12',
  /** Fundo de erro. */
  surfaceBad: '#3b1d1d',
  /** Acao destrutiva solida (excluir). */
  danger: '#7f1d1d',

  /** Trilho vazio do medidor. */
  gaugeTrack: '#242a35',
  /** Marcacoes de escala do medidor. */
  gaugeTick: '#4b5563',
  /** Fio da zona de reserva no medidor. */
  gaugeReserve: '#ef4444',

  /** Botao de gravar: parado (contorno) e gravando (preenchido). */
  recordIdle: '#22c55e',
  recordActive: '#dc2626',
} as const;

export const radius = {
  sm: 8,
  md: 10,
  lg: 14,
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
} as const;

/**
 * Altura minima de alvo de toque. O guideline de acessibilidade e 44px; usar
 * `styles.touchTarget` em vez de padding alto e fino evita alvos de 32px que
 * erram com o dedo dentro de um carro em movimento.
 */
export const touchTarget = 44;

/** Area de toque extra para alvos que visualmente sao menores que 44px. */
export const hitSlop = { top: 8, bottom: 8, left: 8, right: 8 } as const;