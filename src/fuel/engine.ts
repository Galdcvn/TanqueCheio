import type {
  Dashboard,
  FuelEvent,
  FuelState,
  Refuel,
  Settings,
  TankAdjustment,
} from './types';

/**
 * Motor de combustivel. Funcoes PURAS: nao tocam em banco, rede nem React.
 * Por isso os testes rodam em Node com vitest, sem Android.
 *
 * Modelo mental:
 * - existe UM "ponto de referencia" (litros_no_ponto, distancia_no_ponto);
 * - tudo o que acontece entre um evento e o seguinte e estimado por distancia;
 * - o consumo so muda quando um "tanque cheio" fornece evidencia suficiente.
 */

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

/**
 * Estado inicial: tanque cheio no primeiro uso. Sem nenhum abastecimento
 * registrado, o app assume tanque cheio no odometro 0 do proprio app (nao o
 * odometro real da moto).
 */
/**
 * Odômetro efetivo do app = distância medida pelo GPS + distâncias informadas
 * à mão.
 *
 * Por que somar e não substituir: as entradas manuais são rarezas de
 * emergência (GPS quebrado, túnel longo, moto emprestada). Tratar cada uma
 * como um novo odômetro zerado jogaria fora todo o histórico de combustível e
 * quebraria a referência do painel. Somando, o odômetro é uma curva
 * monótona e tudo o que já foi registrado continua valendo.
 *
 * Ordem importa: a soma é feita em metros e só depois convertida, senão
 * arredondamentos de km se acumulam a cada entrada.
 */
export function effectiveOdometer(
  gpsMeters: number,
  manualDistances: { meters: number }[]
): number {
  const manualMeters = manualDistances.reduce((acc, d) => acc + Math.max(0, d.meters), 0);
  return Math.max(0, gpsMeters) + manualMeters;
}

/*
 * Nota de projeto: registrar uma distância manual NÃO precisa de função no
 * motor. É só somar os metros em `effectiveOdometer` e deixar `estimate()`
 * aplicar a conta de sempre (km rodados / consumo). O ponto de referência
 * (litros + odômetro do último abastecimento) fica onde está, e a distância
 * desde a referência cresce sozinha. Qualquer código que "ajustasse" o
 * estado aqui estaria duplicando a fórmula e criaria dois caminhos para o
 * mesmo cálculo.
 */

export function initialState(settings: Settings): FuelState {
  return {
    reference: {
      litersAtPoint: settings.tankCapacityLiters,
      odometerMeters: 0,
      createdAt: 0,
    },
    fullTankOdometer: 0,
    calibrated: [],
    consumptionKmPerLiter: resolveConsumption(null, settings),
    discardedShortSegments: 0,
  };
}

/**
 * Consumo a usar no painel.
 *
 * Ordem de precedencia:
 * 1. override manual (o usuario disse qual o consumo dele e quer usar esse);
 * 2. media dos trechos calibrados (medicao real da propria moto);
 * 3. valor inicial (antes de qualquer medicao).
 */
export function resolveConsumption(
  calibratedMean: number | null,
  settings: Settings
): number {
  const override = settings.consumptionOverrideKmPerLiter;
  if (override != null && Number.isFinite(override) && override > 0) return override;
  if (calibratedMean != null && Number.isFinite(calibratedMean) && calibratedMean > 0) {
    return calibratedMean;
  }
  return settings.initialKmPerLiter;
}

/** Teto do tanque no estado inicial (primeiro "marcar tanque cheio"). */
export function markFullTank(
  state: FuelState,
  odometerMeters: number,
  settings: Settings,
  createdAt = 0
): FuelState {
  return {
    ...state,
    reference: {
      litersAtPoint: settings.tankCapacityLiters,
      odometerMeters,
      createdAt,
    },
    fullTankOdometer: odometerMeters,
  };
}

/**
 * Abastecimento com "encheu o tanque": o unico evento que calibra o consumo.
 *
 * consumo_do_trecho = km desde o ultimo tanque cheio / litros colocados.
 * Trechos abaixo de `minCalibrationDistanceKm` sao descartados para nao distorcer
 * (abastecer 3 L depois de rodar 20 km nao diz nada sobre o consumo real).
 */
export function registerFullRefuel(
  state: FuelState,
  refuel: Refuel,
  settings: Settings
): FuelState {
  const odometer = refuel.odometerMeters ?? state.reference.odometerMeters;
  const distanceKm =
    state.fullTankOdometer == null
      ? 0
      : Math.max(0, (odometer - state.fullTankOdometer) / 1000);

  let calibrated = state.calibrated;
  let discarded = state.discardedShortSegments;

  if (refuel.liters > 0 && distanceKm > 0) {
    if (distanceKm >= settings.minCalibrationDistanceKm) {
      const segment = distanceKm / refuel.liters;
      calibrated = [segment, ...state.calibrated].slice(0, settings.calibrationWindow);
    } else {
      discarded = state.discardedShortSegments + 1;
    }
  }
  // distanceKm == 0 significa que este é o primeiro "tanque cheio" do app, e
  // portanto só está estabelecendo a linha de base. Não é uma medição
  // descartada — contá-lo como tal inflaria o contador e esconderia quantos
  // trechos curtos foram mesmo perdidos.

  return {
    reference: {
      litersAtPoint: settings.tankCapacityLiters,
      odometerMeters: odometer,
      createdAt: refuel.createdAt,
    },
    fullTankOdometer: odometer,
    calibrated,
    discardedShortSegments: discarded,
    consumptionKmPerLiter: resolveConsumption(
      calibrated.length > 0 ? mean(calibrated) : null,
      settings
    ),
  };
}

/**
 * Abastecimento parcial: soma ao nivel estimado e nao calibra nada.
 * Se o tanque nao couber tudo, sobra (exatamente como na vida real).
 */
export function registerPartialRefuel(
  state: FuelState,
  refuel: Refuel,
  settings: Settings
): FuelState {
  const odometer = refuel.odometerMeters ?? state.reference.odometerMeters;
  const remaining = estimate(state, odometer, settings).litersRemaining;
  const litersAtPoint = clamp(
    remaining + refuel.liters,
    0,
    settings.tankCapacityLiters
  );

  return {
    ...state,
    reference: { litersAtPoint, odometerMeters: odometer, createdAt: refuel.createdAt },
  };
}

/** Correcao manual do nivel ("agora tenho uns 4 L"). */
export function registerAdjustment(
  state: FuelState,
  adjustment: TankAdjustment,
  settings: Settings
): FuelState {
  const odometer =
    adjustment.odometerMeters ?? state.reference.odometerMeters;
  return {
    ...state,
    reference: {
      litersAtPoint: clamp(
        adjustment.litersSet,
        0,
        settings.tankCapacityLiters
      ),
      odometerMeters: odometer,
      createdAt: adjustment.createdAt,
    },
  };
}

/** Painel: tudo derivado da distancia desde o ponto de referencia. */
export function estimate(
  state: FuelState,
  odometerMeters: number,
  settings: Settings,
  capacityWarning: string | null = null
): Dashboard {
  const distanceKm = Math.max(0, (odometerMeters - state.reference.odometerMeters) / 1000);
  const consumption = state.consumptionKmPerLiter;

  const litersUsed = consumption > 0 ? distanceKm / consumption : 0;
  const litersRemaining = clamp(
    state.reference.litersAtPoint - litersUsed,
    0,
    settings.tankCapacityLiters
  );

  return {
    odometerMeters,
    distanceSinceReferenceKm: distanceKm,
    litersUsed,
    litersRemaining,
    rangeKm: litersRemaining * consumption,
    consumptionKmPerLiter: consumption,
    isReserve: litersRemaining > 0 && litersRemaining <= settings.reserveThresholdLiters,
    isEmpty: litersRemaining <= 0.001,
    capacityWarning,
  };
}

/**
 * RF9: maior abastecimento completo observado a partir de um nivel estimado
 * baixo. Sugere aumentar a capacidade configurada; o usuario aceita ou recusa.
 *
 * Regra: se o tanque estava em nivel baixo (< 25% da capacidade), a quantidade
 * que encheu o tanque e uma evidencia melhor da capacidade real do que o manual.
 */
export function suggestCapacity(
  state: FuelState,
  refuel: Refuel,
  settings: Settings
): { suggestedLiters: number; reason: string } | null {
  if (!refuel.isFull) return null;
  const odometer = refuel.odometerMeters ?? state.reference.odometerMeters;

  const remaining = estimate(state, odometer, settings).litersRemaining;
  const lowLevel = remaining < settings.tankCapacityLiters * 0.25;
  if (!lowLevel) return null;
  if (refuel.liters <= settings.tankCapacityLiters) return null;

  const implied = remaining + refuel.liters;
  return {
    suggestedLiters: Math.round(implied * 100) / 100,
    reason: `O tanque estava em ~${remaining.toFixed(1).replace('.', ',')} L e voce colocou ${refuel.liters
      .toFixed(1)
      .replace('.', ',')} L para encher. Isso sugere ${implied
      .toFixed(1)
      .replace('.', ',')} L de capacidade.`,
  };
}

/**
 * Reconstroi o estado a partir do historico (usado apos editar/excluir).
 *
 * A ordem de aplicacao e por ODOMETRO, nao por data de criacao. Sao quase
 * sempre a mesma coisa, mas nao exatamente: o app permite corrigir o
 * odometro/registrar dois abastecimentos no mesmo minuto, e data pode vir
 * embaralhada entre trechos lidos em consultas diferentes. O odometro e a
 * ordem fisica do OILHA a O TANQUE, que e o que o motor precisa.
 *
 * Empates no odometro sao desempatados por createdAt e, se ainda assim
 * empatar, pela ordem de insercao (Array.sort e estavel), entao o resultado
 * continua deterministico.
 */
export function replay(
  events: FuelEvent[],
  settings: Settings,
  baseOdometerMeters = 0
): FuelState {
  const odometerOf = (e: FuelEvent): number | null =>
    e.data.odometerMeters ?? null;

  const ordered = [...events].sort((a, b) => {
    const oa = odometerOf(a);
    const ob = odometerOf(b);
    if (oa != null && ob != null && oa !== ob) return oa - ob;
    if (oa == null && ob == null) return a.data.createdAt - b.data.createdAt;
    // Evento sem odometro vai para o fim: nao sabemos onde ele acontece.
    if (oa == null) return 1;
    return -1;
  });
  let state = markFullTank(initialState(settings), baseOdometerMeters, settings);

  for (const event of ordered) {
    if (event.kind === 'adjustment') {
      state = registerAdjustment(state, event.data, settings);
    } else if (event.data.isFull) {
      state = registerFullRefuel(state, event.data, settings);
    } else {
      state = registerPartialRefuel(state, event.data, settings);
    }
  }
  return state;
}