import { describe, expect, it } from 'vitest';

import { effectiveOdometer, estimate, replay } from './engine';
import type { FuelEvent, Refuel, Settings } from './types';
import { DEFAULT_SETTINGS } from './types';

const S: Settings = DEFAULT_SETTINGS;
const m = (km: number) => km * 1000;

function refuel(
  id: string,
  createdAt: number,
  liters: number,
  isFull: boolean,
  odometerKm: number
): Refuel {
  return { id, createdAt, liters, isFull, odometerMeters: m(odometerKm) };
}

/**
 * Feature: sem GPS, o usuário informa os km rodados e o app acerta o
 * combustível usando o rendimento vigente. É o fallback que mantém o app útil
 * quando o GPS falha.
 */
describe('distancia manual (fallback sem GPS)', () => {
  it('entra somada ao odometro do GPS', () => {
    const total = effectiveOdometer(m(1000), [{ meters: m(180) }, { meters: m(20) }]);
    expect(total).toBe(m(1200));
  });

  it('com GPS parado, a distancia manual sozinha move o odometro', () => {
    // O caso de uso: GPS quebrado a viagem inteira.
    expect(effectiveOdometer(0, [{ meters: m(180) }])).toBe(m(180));
  });

  it('ignora entrada com distancia negativa ou zero', () => {
    const total = effectiveOdometer(m(100), [{ meters: -50 }, { meters: 0 }, { meters: m(10) }]);
    expect(total).toBe(m(110));
  });

  it('desconta o combustivel usando o rendimento vigente', () => {
    // Tanque cheio em 0 km, 11,6 L.
    const state = replay([{ kind: 'refuel', data: refuel('r1', 0, 5, true, 0) }], S);
    const consumo = state.consumptionKmPerLiter;
    expect(consumo).toBe(S.initialKmPerLiter);

    // GPS parado o tempo todo; o usuário andou 180 km.
    const odometer = effectiveOdometer(0, [{ meters: m(180) }]);
    const d = estimate(state, odometer, S);

    // 180 km / 31 km/l = 5,806 L
    expect(d.litersRemaining).toBeCloseTo(11.6 - 180 / 31, 6);
    expect(d.distanceSinceReferenceKm).toBeCloseTo(180, 6);
    expect(d.isEmpty).toBe(false);
  });

  it('funciona com o consumo ja calibrado por um trecho com GPS', () => {
    // 155 km de GPS a 31 km/l calibram o consumo.
    const events: FuelEvent[] = [
      { kind: 'refuel', data: refuel('r1', 0, 5, true, 0) },
      { kind: 'refuel', data: refuel('r2', 1, 5, true, 155) },
    ];
    const state = replay(events, S);
    expect(state.consumptionKmPerLiter).toBeCloseTo(31, 6);

    // Depois o GPS falha: 310 km informados a mao.
    const odometer = effectiveOdometer(m(155), [{ meters: m(310) }]);
    const d = estimate(state, odometer, S);

    expect(d.distanceSinceReferenceKm).toBeCloseTo(310, 6);
    expect(d.litersRemaining).toBeCloseTo(1.6, 6);
    expect(d.isEmpty).toBe(false);
  });

  it('a soma nunca zera o historico de combustivel', () => {
    // Entrada manual nao pode virar um novo "odometro zero": se isso
    // acontecesse, todo o historico de abastecimentos viraria invalido.
    const events: FuelEvent[] = [
      { kind: 'refuel', data: refuel('r1', 0, 5, true, 0) },
      { kind: 'refuel', data: refuel('r2', 1, 5, true, 155) },
    ];
    const comManual = replay(events, S);
    const semManual = replay(events, S);

    const antes = estimate(semManual, m(465), S);
    const depois = estimate(comManual, effectiveOdometer(m(285), [{ meters: m(180) }]), S);

    // Mesma distância efetiva => mesmo painel, seja ela medida ou informada.
    expect(depois.distanceSinceReferenceKm).toBeCloseTo(antes.distanceSinceReferenceKm, 6);
    expect(depois.litersRemaining).toBeCloseTo(antes.litersRemaining, 6);
  });

  it('acerta o combustivel mesmo com muitos dias sem GPS', () => {
    const state = replay([{ kind: 'refuel', data: refuel('r1', 0, 5, true, 0) }], S);
    // 900 km informados de uma vez (fim de semana sem sinal).
    const d = estimate(state, effectiveOdometer(0, [{ meters: m(900) }]), S);

    expect(d.litersRemaining).toBe(0);
    expect(d.isEmpty).toBe(true);
    expect(d.rangeKm).toBe(0);
  });
});
