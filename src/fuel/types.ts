export type VehicleType = 'moto' | 'carro' | 'outro';

export type Vehicle = {
  id: string;
  name: string;
  type: VehicleType | string;
  tankCapacityLiters: number;
  initialKmPerLiter: number;
  reserveThresholdLiters: number;
  consumptionOverrideKmPerLiter: number | null;
  calibrationWindow: number;
  minCalibrationDistanceKm: number;
  odometerInitialMeters: number;
  isDefault: boolean;
};

export type Settings = {
  /** Capacidade do tanque em litros (manual da Kansas 150 = 11,6). */
  tankCapacityLiters: number;
  /** Consumo inicial em km/l, usado antes da primeira calibracao. */
  initialKmPerLiter: number;
  /**
   * Consumo travado manualmente em km/l.
   *
   * `initialKmPerLiter` so vale antes da primeira calibracao: depois que um
   * "tanque cheio" mede o consumo real, o painel passa a usar a media dos
   * trechos e editar o valor inicial nao muda nada na tela. Este campo existe
   * para o caso "eu sei meu consumo, quero so usar esse numero" — ele tem
   * precedencia sobre a media calibrada. `null` = sem override.
   */
  consumptionOverrideKmPerLiter: number | null;
  /** Abaixo disso, o app avisa que o tanque esta na reserva. */
  reserveThresholdLiters: number;
  /** Quantos trechos calibrados entram na media movel. */
  calibrationWindow: number;
  /** Trechos menores que isso nao calibram (evita distorcao). */
  minCalibrationDistanceKm: number;
};

export const DEFAULT_SETTINGS: Settings = {
  tankCapacityLiters: 11.6,
  initialKmPerLiter: 31,
  consumptionOverrideKmPerLiter: null,
  reserveThresholdLiters: 1.5,
  calibrationWindow: 5,
  minCalibrationDistanceKm: 50,
};

/** Ultimo evento que definiu o nivel do tanque. */
export type ReferencePoint = {
  /** Litros que havia no tanque no instante do evento. */
  litersAtPoint: number;
  /** Odometro (metros) no instante do evento. */
  odometerMeters: number;
  createdAt: number;
};

export type Refuel = {
  id: string;
  createdAt: number;
  liters: number;
  isFull: boolean;
  odometerMeters: number | null;
  /** Valor total pago (R$). null/undefined = não informado (registros antigos). */
  totalCost?: number | null;
  /** ID do veículo associado (preenchido a partir da migração M5). */
  vehicleId?: string | null;
};

export type TankAdjustment = {
  id: string;
  createdAt: number;
  litersSet: number;
  odometerMeters: number | null;
};

export type FuelState = {
  reference: ReferencePoint;
  /** Odometro do ultimo "tanque cheio", inicio do trecho em calibracao. */
  fullTankOdometer: number | null;
  /** Consumos calibrados (km/l) mais recentes primeiro. */
  calibrated: number[];
  /** Consumo medio em uso. */
  consumptionKmPerLiter: number;
  /** Quantos trechos foram descartados por serem curtos demais. */
  discardedShortSegments: number;
};

export type Dashboard = {
  odometerMeters: number;
  distanceSinceReferenceKm: number;
  litersUsed: number;
  litersRemaining: number;
  rangeKm: number;
  consumptionKmPerLiter: number;
  isReserve: boolean;
  isEmpty: boolean;
  /** Preenchido quando o ultimo "tanque cheio" excedeu a capacidade configurada. */
  capacityWarning: string | null;
};

export type FuelEvent =
  | { kind: 'refuel'; data: Refuel }
  | { kind: 'adjustment'; data: TankAdjustment };

/**
 * Distância percorrida informada à mão.
 *
 * Existe para o caso de o GPS não funcionar: sem isso o odômetro do app nunca
 * sai do zero e o consumo fica congelado, sem forma de estimar combustível.
 * O usuário diz "rodei 180 km" e o motor aplica a mesma conta de sempre.
 *
 * Guarda `odometerMeters` do momento da entrada só para exibir e auditar; quem
 * calcula é `effectiveOdometer`.
 */
export type ManualDistance = {
  id: string;
  createdAt: number;
  meters: number;
  /** Odômetro efetivo do app quando o usuário fez a entrada. */
  odometerMeters: number | null;
};