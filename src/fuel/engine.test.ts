import { describe, expect, it } from 'vitest';

import {
  estimate,
  initialState,
  markFullTank,
  registerAdjustment,
  registerFullRefuel,
  registerPartialRefuel,
  replay,
  suggestCapacity,
} from './engine';
import { DEFAULT_SETTINGS } from './types';
import type { Refuel, Settings } from './types';

const S: Settings = {
  ...DEFAULT_SETTINGS,
  tankCapacityLiters: 11.6,
  initialKmPerLiter: 31,
  reserveThresholdLiters: 1.5,
  calibrationWindow: 5,
  minCalibrationDistanceKm: 50,
};

function fullRefuel(over: Partial<Refuel> = {}): Refuel {
  return {
    id: 'r1',
    createdAt: 0,
    liters: 11.6,
    isFull: true,
    odometerMeters: 0,
    ...over,
  };
}

describe('tanque cheio', () => {
  it('zera a referencia para a capacidade e zera o odometro do trecho', () => {
    const s0 = markFullTank(initialState(S), 0, S);
    const s1 = registerFullRefuel(s0, fullRefuel({ odometerMeters: 360_000 }), S);

    expect(s1.reference.litersAtPoint).toBe(11.6);
    expect(s1.fullTankOdometer).toBe(360_000);
    // 360 km / 11,6 L = 31,03 km/l -> acima do minimo, entra na calibracao
    expect(s1.consumptionKmPerLiter).toBeCloseTo(31.03, 2);
  });

  it('descarta trecho abaixo de 50 km e mantem o consumo anterior', () => {
    let s = markFullTank(initialState(S), 0, S);
    // 40 km a 20 L = 2 km/l (absurdo) mas curto demais -> nao pode calibrar
    s = registerFullRefuel(s, fullRefuel({ liters: 20, odometerMeters: 40_000 }), S);
    expect(s.consumptionKmPerLiter).toBe(31);
    expect(s.calibrated).toHaveLength(0);
    expect(s.discardedShortSegments).toBe(1);
  });
});

describe('abastecimento parcial', () => {
  it('soma ao nivel estimado e nao calibra', () => {
    let s = markFullTank(initialState(S), 0, S);
    // rodou 310 km => gastou 10 L, sobraram 1,6 L
    const d = estimate(s, 310_000, S);
    expect(d.litersUsed).toBeCloseTo(10, 6);
    expect(d.litersRemaining).toBeCloseTo(1.6, 6);

    s = registerPartialRefuel(
      s,
      { id: 'p1', createdAt: 1, liters: 5, isFull: false, odometerMeters: 310_000 },
      S
    );
    // 1,6 + 5 = 6,6 L; consumo continua o inicial
    expect(s.reference.litersAtPoint).toBeCloseTo(6.6, 6);
    expect(s.consumptionKmPerLiter).toBe(31);
    expect(s.calibrated).toHaveLength(0);
  });

  it('limita na capacidade do tanque', () => {
    let s = markFullTank(initialState(S), 0, S);
    s = registerPartialRefuel(
      s,
      { id: 'p1', createdAt: 1, liters: 20, isFull: false, odometerMeters: 0 },
      S
    );
    expect(s.reference.litersAtPoint).toBe(11.6);
  });
});

describe('correcao manual', () => {
  it('redefine o nivel sem mexer no consumo', () => {
    let s = markFullTank(initialState(S), 0, S);
    s = registerAdjustment(
      s,
      { id: 'a1', createdAt: 5, litersSet: 4, odometerMeters: 100_000 },
      S
    );
    expect(s.reference.litersAtPoint).toBe(4);
    expect(s.consumptionKmPerLiter).toBe(31);

    // 61 km depois => 61/31 = 1,9677 L gastos
    const d = estimate(s, 161_000, S);
    expect(d.litersRemaining).toBeCloseTo(2.032, 3);
    expect(d.distanceSinceReferenceKm).toBeCloseTo(61, 6);

    // 124 km depois => 4 L consumidos => tanque vazio (clamp em 0)
    const empty = estimate(s, 224_000, S);
    expect(empty.litersRemaining).toBe(0);
    expect(empty.isEmpty).toBe(true);
  });

  it('nunca aceita nivel acima da capacidade', () => {
    let s = markFullTank(initialState(S), 0, S);
    s = registerAdjustment(
      s,
      { id: 'a1', createdAt: 5, litersSet: 99, odometerMeters: 0 },
      S
    );
    expect(s.reference.litersAtPoint).toBe(11.6);
  });
});

describe('calibracao de consumo', () => {
  it('media movel dos ultimos 5 trechos calibrados', () => {
    let s = markFullTank(initialState(S), 0, S);
    // trecho 1: 372 km com 12 L => 31,0 km/l
    s = registerFullRefuel(s, fullRefuel({ id: 'a', liters: 12, odometerMeters: 372_000 }), S);
    expect(s.consumptionKmPerLiter).toBeCloseTo(31, 2);

    // trecho 2: 350 km com 12 L => 29,1667 km/l
    s = registerFullRefuel(
      s,
      fullRefuel({ id: 'b', liters: 12, odometerMeters: 722_000 }),
      S
    );
    expect(s.calibrated).toHaveLength(2);
    expect(s.consumptionKmPerLiter).toBeCloseTo((31 + 350 / 12) / 2, 4);

    // mais 4 trechos, e a janela nunca passa de 5
    for (let i = 3; i <= 7; i++) {
      const prev = s.fullTankOdometer ?? 0;
      s = registerFullRefuel(
        s,
        fullRefuel({ id: `r${i}`, liters: 10, odometerMeters: prev + 310_000 }),
        S
      );
    }
    expect(s.calibrated).toHaveLength(5);
  });

  it('usa o mais recente quando a janela e 1', () => {
    const s1: Settings = { ...S, calibrationWindow: 1 };
    let s = markFullTank(initialState(s1), 0, s1);
    s = registerFullRefuel(s, fullRefuel({ liters: 10, odometerMeters: 310_000 }), s1);
    expect(s.consumptionKmPerLiter).toBeCloseTo(31, 4);
    s = registerFullRefuel(s, fullRefuel({ liters: 10, odometerMeters: 610_000 }), s1);
    expect(s.consumptionKmPerLiter).toBeCloseTo(30, 4);
  });

  it('ignora trechos curtos e nao entra na media', () => {
    let s = markFullTank(initialState(S), 0, S);
    s = registerFullRefuel(s, fullRefuel({ liters: 10, odometerMeters: 310_000 }), S);
    const good = s.consumptionKmPerLiter;
    s = registerFullRefuel(s, fullRefuel({ id: 'x', liters: 2, odometerMeters: 330_000 }), S);
    expect(s.consumptionKmPerLiter).toBe(good);
    expect(s.calibrated).toHaveLength(1);
  });
});

describe('calibracao de capacidade', () => {
  it('sugere capacidade quando encheu a partir de nivel baixo', () => {
    let s = markFullTank(initialState(S), 0, S);
    // tanque quase vazio: rodou 341 km => 11 L gastos de 11,6
    const before = estimate(s, 341_000, S).litersRemaining;
    expect(before).toBeLessThan(S.tankCapacityLiters * 0.25);

    const r: Refuel = { id: 'r', createdAt: 1, liters: 12.5, isFull: true, odometerMeters: 341_000 };
    const suggestion = suggestCapacity(s, r, S);
    expect(suggestion).not.toBeNull();
    expect(suggestion!.suggestedLiters).toBeCloseTo(before + 12.5, 2);
    expect(suggestion!.reason).toContain('capacidade');
  });

  it('nao sugere quando o tanque nao estava baixo', () => {
    const s = markFullTank(initialState(S), 0, S);
    const suggestion = suggestCapacity(
      s,
      { id: 'r', createdAt: 1, liters: 5, isFull: true, odometerMeters: 10_000 },
      S
    );
    expect(suggestion).toBeNull();
  });

  it('nao sugere em abastecimento parcial', () => {
    const s = markFullTank(initialState(S), 0, S);
    expect(
      suggestCapacity(
        s,
        { id: 'r', createdAt: 1, liters: 5, isFull: false, odometerMeters: 341_000 },
        S
      )
    ).toBeNull();
  });
});

describe('painel', () => {
  it('litros restantes nunca ficam negativos', () => {
    let s = markFullTank(initialState(S), 0, S);
    const d = estimate(s, 2_000_000, S);
    expect(d.litersRemaining).toBe(0);
    expect(d.isEmpty).toBe(true);
    expect(d.isReserve).toBe(false);
  });

  it('autonomia = litros restantes x consumo', () => {
    const s = markFullTank(initialState(S), 0, S);
    const d = estimate(s, 155_000, S);
    // 5 L gastos => 6,6 L restantes => 6,6 * 31 = 204,6 km
    expect(d.litersRemaining).toBeCloseTo(6.6, 6);
    expect(d.rangeKm).toBeCloseTo(204.6, 6);
  });

  it('alerta de reserva dispara abaixo do limite', () => {
    let s = markFullTank(initialState(S), 0, S);
    s = registerAdjustment(
      s,
      { id: 'a', createdAt: 1, litersSet: 1.4, odometerMeters: 0 },
      S
    );
    const d = estimate(s, 0, S);
    expect(d.isReserve).toBe(true);
  });

  it('autonomia de tanque cheio com calibracao real', () => {
    let s = markFullTank(initialState(S), 0, S);
    s = registerFullRefuel(s, fullRefuel({ liters: 10, odometerMeters: 300_000 }), S);
    const d = estimate(s, 300_000, S);
    expect(d.consumptionKmPerLiter).toBeCloseTo(30, 6);
    expect(d.rangeKm).toBeCloseTo(11.6 * 30, 6);
  });
});

describe('replay do historico', () => {
  it('reconstroi o mesmo estado da sequencia gravada', () => {
    const events = [
      { kind: 'refuel' as const, data: fullRefuel({ id: 'a', liters: 10, odometerMeters: 300_000, createdAt: 1 }) },
      { kind: 'refuel' as const, data: { id: 'b', createdAt: 2, liters: 4, isFull: false, odometerMeters: 400_000 } },
      { kind: 'refuel' as const, data: { id: 'c', createdAt: 3, liters: 10, isFull: true, odometerMeters: 700_000 } },
    ];

    const rebuilt = replay(events, S);

    let seq = markFullTank(initialState(S), 0, S);
    for (const e of events) {
      if (e.kind === 'refuel' && e.data.isFull) seq = registerFullRefuel(seq, e.data, S);
    }
    expect(rebuilt.consumptionKmPerLiter).toBeCloseTo(seq.consumptionKmPerLiter, 9);
    expect(rebuilt.fullTankOdometer).toBe(seq.fullTankOdometer);
  });

  it('ordena por data mesmo se vierem fora de ordem', () => {
    const events = [
      { kind: 'refuel' as const, data: fullRefuel({ id: 'b', liters: 10, odometerMeters: 700_000, createdAt: 9 }) },
      { kind: 'refuel' as const, data: fullRefuel({ id: 'a', liters: 10, odometerMeters: 300_000, createdAt: 1 }) },
    ];
    const rebuilt = replay(events, S);
    expect(rebuilt.fullTankOdometer).toBe(700_000);
  });
});