import { NativeModule, requireNativeModule } from 'expo';

import type {
  AdjustmentRow,
  DeletableTable,
  FuelStatus,
  ManualDistanceRow,
  RefuelRow,
  TanqueTrackingModuleEvents,
  TrackingStats,
  TrackingStatus,
  TripSummary,
} from './TanqueTracking.types';

declare class TanqueTrackingNativeModule extends NativeModule<TanqueTrackingModuleEvents> {
  start(): Promise<TrackingStatus>;
  stop(): Promise<TrackingStatus>;
  isRunning(): boolean;
  getStatus(): Promise<TrackingStatus>;
  getTrips(limit: number): Promise<TripSummary[]>;
  getTripPoints(tripId: string): Promise<import('./TanqueTracking.types').TripPoint[]>;
  getStats(): Promise<TrackingStats>;
  getFuelStatus(): Promise<FuelStatus>;

  listVehicles(): Promise<import('./TanqueTracking.types').VehicleRow[]>;
  getActiveVehicle(): Promise<import('./TanqueTracking.types').VehicleRow | null>;
  setActiveVehicle(id: string): Promise<import('./TanqueTracking.types').VehicleRow | null>;
  createVehicle(params: {
    name: string;
    type: string;
    tankCapacityLiters: number;
    initialKmPerLiter: number;
    reserveThresholdLiters: number;
    consumptionOverrideKmPerLiter: number | null;
    calibrationWindow: number;
    minCalibrationDistanceKm: number;
    odometerInitialMeters: number;
    isDefault: boolean;
  }): Promise<import('./TanqueTracking.types').VehicleRow>;
  updateVehicle(params: {
    id: string;
    name: string;
    type: string;
    tankCapacityLiters: number;
    initialKmPerLiter: number;
    reserveThresholdLiters: number;
    consumptionOverrideKmPerLiter: number | null;
    calibrationWindow: number;
    minCalibrationDistanceKm: number;
    odometerInitialMeters: number;
    isDefault: boolean;
  }): Promise<import('./TanqueTracking.types').VehicleRow>;
  deleteVehicle(id: string): Promise<void>;

  getSetting(key: string): Promise<string | null>;
  setSetting(key: string, value: string): Promise<void>;

  addRefuel(
    liters: number,
    isFull: boolean,
    odometerMeters: number,
    totalCost: number | null
  ): Promise<RefuelRow>;
  listRefuels(limit: number): Promise<RefuelRow[]>;
  getRefuel(id: string): Promise<RefuelRow | null>;
  updateRefuel(
    id: string,
    liters: number,
    isFull: boolean,
    odometerMeters: number,
    totalCost: number | null
  ): Promise<void>;

  addAdjustment(litersSet: number, odometerMeters: number): Promise<AdjustmentRow>;
  listAdjustments(limit: number): Promise<AdjustmentRow[]>;
  getAdjustment(id: string): Promise<AdjustmentRow | null>;

  /** Fallback quando o GPS não funciona: soma distância informada à mão. */
  addManualDistance(meters: number, odometerMeters: number): Promise<ManualDistanceRow>;
  listManualDistances(limit: number): Promise<ManualDistanceRow[]>;
  getManualDistance(id: string): Promise<ManualDistanceRow | null>;
  updateManualDistance(id: string, meters: number, odometerMeters: number): Promise<void>;

  softDelete(table: DeletableTable, id: string): Promise<number>;

  hasNotificationPermission(): boolean;
  requestNotificationPermission(): Promise<boolean>;

  getPendingSyncCount(): Promise<number>;
  markSynced(table: string): Promise<void>;

  hasOverlayPermission(): boolean;
  requestOverlayPermission(): Promise<void>;
  startOverlay(): Promise<void>;
  stopOverlay(): Promise<void>;
}

export default requireNativeModule<TanqueTrackingNativeModule>('TanqueTracking');
