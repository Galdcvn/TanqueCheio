import { describe, expect, it } from 'vitest';

import { initialState, replay, resolveConsumption } from './engine';
import { DEFAULT_SETTINGS } from './types';
import type { Refuel, Settings } from './types';

const S: Settings = { ...DEFAULT_SETTINGS };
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
 * Consumo travado manualmente.
 *
 * Motivo: `initialKmPerLiter` é engolido assim que existe uma calibração real —
 * o painel passa a mostrar a média medida e editar o valor inicial não muda
 * nada na tela. O usuário que sabe o próprio consumo precisa de um caminho que
 * realmente passe a valer, senão o controle vira enfeite.
 */
describe('override de consumo', () => {
  it('sem override e sem calibracao, usa o valor inicial', () => {
    expect(resolveConsumption(null, S)).toBe(31);
  });

  it('sem override, a media calibrada tem precedencia sobre o valor inicial', () => {
    expect(resolveConsumption(28, S)).toBe(28);
  });

  it('com override, o valor do usuario vence a media calibrada', () => {
    const s: Settings = { ...S, consumptionOverrideKmPerLiter: 25 };
    expect(resolveConsumption(28, s)).toBe(25);
  });

  it('override invalido (zero, negativo, NaN) e ignorado', () => {
    expect(resolveConsumption(28, { ...S, consumptionOverrideKmPerLiter: 0 })).toBe(28);
    expect(resolveConsumption(28, { ...S, consumptionOverrideKmPerLiter: -5 })).toBe(28);
    expect(resolveConsumption(28, { ...S, consumptionOverrideKmPerLiter: NaN })).toBe(28);
  });

  it('o estado inicial ja nasce com o override aplicado', () => {
    const s: Settings = { ...S, consumptionOverrideKmPerLiter: 22 };
    expect(initialState(s).consumptionKmPerLiter).toBe(22);
  });

  it('registrar tanque cheio nao apaga o override', () => {
    const s: Settings = { ...S, consumptionOverrideKmPerLiter: 22 };
    const state = replay(
      [
        { kind: 'refuel' as const, data: refuel('r1', 0, 5, true, 0) },
        // 155 km / 5 L = 31 km/l medidos. A media e 31, mas o override manda.
        { kind: 'refuel' as const, data: refuel('r2', 1, 5, true, 155) },
      ],
      s
    );

    // A medicao continua registrada e visivel...
    expect(state.calibrated[0]).toBeCloseTo(31, 6);
    // ...mas o consumo em uso e o que o usuario pediu.
    expect(state.consumptionKmPerLiter).toBe(22);
  });

  it('sem override, o mesmo historico usa a media medida', () => {
    const state = replay(
      [
        { kind: 'refuel' as const, data: refuel('r1', 0, 5, true, 0) },
        { kind: 'refuel' as const, data: refuel('r2', 1, 5, true, 155) },
      ],
      S
    );
    expect(state.consumptionKmPerLiter).toBeCloseTo(31, 6);
  });
});
