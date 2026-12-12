export type LocationSourceKind = 'fused' | 'locationmanager' | 'none';

export type TrackingStatus = {
  /** O foreground service está rodando agora. */
  isRunning: boolean;
  /** UUID do trecho em andamento (null se parado). */
  tripId: string | null;
  /** Veículo ativo do trecho em andamento. */
  vehicleId?: string | null;
  /** epoch ms do início do trecho em andamento. */
  startedAt: number | null;
  /** Metros acumulados no trecho em andamento. */
  distanceMeters: number;
  acceptedPoints: number;
  rejectedPoints: number;
  /**
   * Metros que entraram por linha reta em buraco de sinal (túnel, prédio).
   * São estimados, não medidos: a reta é o mínimo do caminho real, então
   * nunca superestima, mas também ignora as curvas.
   */
  estimatedMeters: number;
  /** Quantos buracos de sinal (> 20s sem fix) já aconteceram. */
  gapEvents: number;
  /** Velocidade instantânea (m/s) do GPS. null quando sem leitura válida. */
  currentSpeedMps: number | null;
  source: LocationSourceKind;
  /** Último erro fatal (permissão negada, GPS indisponível...). null se tudo certo. */
  lastError: string | null;
};

export type TanqueTrackingModuleEvents = {
  onStatusChange: (status: TrackingStatus) => void;
};

export type TripSummary = {
  id: string;
  startedAt: number;
  endedAt: number | null;
  distanceMeters: number;
  acceptedPoints: number;
  rejectedPoints: number;
  source: LocationSourceKind | null;
  /** Ver `TrackingStatus.estimatedMeters`. */
  estimatedMeters: number;
  /** Ver `TrackingStatus.gapEvents`. */
  gapEvents: number;
};

export type TrackingStats = {
  /** GPS + entradas manuais: o odômetro efetivo usado pelo motor. */
  totalDistanceMeters: number;
  /** Só o que o GPS mediu. */
  gpsDistanceMeters: number;
  /** Soma das distâncias informadas à mão. */
  manualDistanceMeters: number;
  pointsStored: number;
};

export type TripPoint = {
  lat: number;
  lon: number;
  timestamp: number;
  accuracy: number | null;
  speed: number | null;
};

export type ManualDistanceRow = {
  id: string;
  createdAt: number;
  meters: number;
  odometerMeters: number | null;
};

export type RefuelRow = {
  id: string;
  createdAt: number;
  liters: number;
  isFull: boolean;
  odometerMeters: number | null;
  totalCost: number | null;
};

export type AdjustmentRow = {
  id: string;
  createdAt: number;
  litersSet: number;
  odometerMeters: number | null;
};

/**
 * Tabela onde um registro deletado pode existir. `settings` fica de fora: a
 * coluna deleted_at nao existe nela.
 */
export type DeletableTable = 'trips' | 'refuels' | 'tank_adjustments' | 'manual_distances';

export type FuelStatus = {
  litersRemaining: number;
  kmEstimated: number;
};

export type VehicleType = 'moto' | 'carro' | 'outro';

export type VehicleRow = {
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