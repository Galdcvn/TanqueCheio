import { describe, expect, it } from 'vitest';

import {
  estimate,
  markFullTank,
  registerFullRefuel,
  registerPartialRefuel,
  replay,
  suggestCapacity,
} from './engine';
import type { FuelEvent, Refuel, Settings, TankAdjustment } from './types';
import { DEFAULT_SETTINGS } from './types';

const S: Settings = DEFAULT_SETTINGS;

/** km -> metros. O motor trabalha em metros; os testes em km, que é legivel. */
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

function adjustment(
  id: string,
  createdAt: number,
  litersSet: number,
  odometerKm: number
): TankAdjustment {
  return { id, createdAt, litersSet, odometerMeters: m(odometerKm) };
}

function refuelEvent(r: Refuel): FuelEvent {
  return { kind: 'refuel', data: r };
}

describe('calibracao com media movel', () => {
  it('usa o trecho inteiro entre dois tanques cheios', () => {
    const s = replay(
      [
        refuelEvent(refuel('r1', 0, 5, true, 0)),
        refuelEvent(refuel('r2', 1, 5, true, 155)),
      ],
      S
    );

    // 155 km / 5 L = 31 km/l
    expect(s.calibrated[0]).toBeCloseTo(31, 6);
    expect(s.consumptionKmPerLiter).toBeCloseTo(31, 6);
  });

  it('descarta trechos curtos demais e conta quantos foram', () => {
    const s = replay(
      [
        refuelEvent(refuel('r1', 0, 5, true, 0)),
        refuelEvent(refuel('r2', 1, 2, true, 10)),
        refuelEvent(refuel('r3', 2, 3, true, 90)),
      ],
      S
    );

    // 10 km e curto demais (descartado). 80 km / 3 L = 26,67 km/l.
    expect(s.discardedShortSegments).toBe(1);
    expect(s.calibrated[0]).toBeCloseTo(80 / 3, 6);
  });

  it('o primeiro tanque cheio nao conta como trecho descartado', () => {
    const s = replay(
      [
        refuelEvent(refuel('r1', 0, 5, true, 0)),
        refuelEvent(refuel('r2', 1, 5, true, 200)),
      ],
      S
    );

    // 0 km e a linha de base, nao uma medicao perdida.
    expect(s.discardedShortSegments).toBe(0);
  });

  it('mantem so os N trechos mais recentes na media movel', () => {
    // 6 tanques cheios com trechos de 155..160 km e 5 L cada; janela = 5.
    const trechos = [155, 156, 157, 158, 159, 160];
    let odo = 0;
    const events = trechos.map((km, i) => {
      const before = odo;
      odo += km;
      return refuelEvent(refuel(`r${i}`, i, 5, true, before));
    });

    const s = replay(events, S);
    expect(s.calibrated).toHaveLength(S.calibrationWindow);
    // 6 tanques cheios geram 5 trechos calibrados (o primeiro so fixa a base):
    // 155, 156, 157, 158 e 159 km sobre 5 L cada.
    expect(s.calibrated.map((v) => Number(v.toFixed(2)))).toEqual([
      31.8, 31.6, 31.4, 31.2, 31.0,
    ]);
    expect(s.consumptionKmPerLiter).toBeCloseTo((155 + 156 + 157 + 158 + 159) / 5 / 5, 6);
  });
});

describe('painel apos o trecho', () => {
  it('conta litros e autonomia a partir do tanque cheio', () => {
    const s = replay(
      [
        refuelEvent(refuel('r1', 0, 5, true, 0)),
        refuelEvent(refuel('r2', 1, 5, true, 155)),
      ],
      S
    );
    // Tanque cheio em 155 km, agora em 155 + 310 = 465 km.
    const d = estimate(s, m(465), S);

    expect(d.consumptionKmPerLiter).toBeCloseTo(31, 6);
    expect(d.distanceSinceReferenceKm).toBeCloseTo(310, 6);
    expect(d.litersUsed).toBeCloseTo(10, 6);
    expect(d.litersRemaining).toBeCloseTo(1.6, 6);
    // isReserve e isEmpty sao estados distintos: "vazio" e mais severo e
    // exclui "reserva", para a UI nao mostrar dois avisos ao mesmo tempo.
    expect(d.isEmpty).toBe(false);
    expect(d.isReserve).toBe(false);
    expect(d.rangeKm).toBeCloseTo(1.6 * 31, 4);
  });

  it('avisa reserva quando cruza o limite configurado', () => {
    const s = replay(
      [
        refuelEvent(refuel('r1', 0, 5, true, 0)),
        refuelEvent(refuel('r2', 1, 5, true, 155)),
      ],
      S
    );
    // Limite de reserva: 1,5 L. A 1,6 L restantes nao dispara.
    expect(estimate(s, m(465), S).isReserve).toBe(false);
    // Mais 1 km: 1,6 - 1/31 = 1,568 L, ainda acima.
    expect(estimate(s, m(466), S).isReserve).toBe(false);
    // Mais 2 km: 1,6 - 2/31 = 1,535 L.
    expect(estimate(s, m(467), S).isReserve).toBe(false);
    // Mais 5 km: 1,6 - 5/31 = 1,439 L -> abaixo de 1,5 L.
    const d = estimate(s, m(470), S);
    expect(d.litersRemaining).toBeCloseTo(1.6 - 5 / 31, 6);
    expect(d.isReserve).toBe(true);
    expect(d.isEmpty).toBe(false);
  });

  it('nunca mostra negativo nem autonomia negativa', () => {
    const s = replay([refuelEvent(refuel('r1', 0, 5, true, 0))], S);
    // 500 km depois, a 31 km/l: bem mais que a capacidade inteira.
    const d = estimate(s, m(500), S);

    expect(d.litersRemaining).toBe(0);
    expect(d.litersUsed).toBeGreaterThan(0);
    expect(d.rangeKm).toBe(0);
    expect(d.isEmpty).toBe(true);
    // Vazio exclui reserva: a UI mostra um aviso só.
    expect(d.isReserve).toBe(false);
  });
});

describe('capacidade sugerida', () => {
  it('sugere a capacidade quando o tanque encheu alem do configurado', () => {
    const base = replay([refuelEvent(refuel('r1', 0, 5, true, 0))], S);
    // 310 km a 31 km/l = 10 L usados de 11,6 => 1,6 L no tanque.
    // Encheu com 12,5 L: o tanque real e ~14,1 L, nao 11,6.
    const novo = refuel('r2', 1, 12.5, true, 310);

    const s = suggestCapacity(base, novo, S);
    expect(s).not.toBeNull();
    expect(s!.suggestedLiters).toBeCloseTo(1.6 + 12.5, 2);
  });

  it('nao sugere nada quando o tanque cheio faz sentido', () => {
    const base = replay([refuelEvent(refuel('r1', 0, 5, true, 0))], S);
    const novo = refuel('r2', 1, 8, true, 310);

    // Sobram ~1,6 L; encher com 8 L daria 9,6 L, abaixo dos 11,6 L do manual.
    expect(suggestCapacity(base, novo, S)).toBeNull();
  });

  it('ignora abastecimento parcial', () => {
    const base = replay([refuelEvent(refuel('r1', 0, 5, true, 0))], S);
    const novo = refuel('r2', 1, 12.5, false, 310);

    expect(suggestCapacity(base, novo, S)).toBeNull();
  });

  it('detecta capacidade pequena demais mesmo com litros plausiveis', () => {
    // Capacidade configurada 8 L, mas o tanque real e maior.
    const settings: Settings = { ...S, tankCapacityLiters: 8 };
    const base = replay(
      [
        refuelEvent(refuel('r1', 0, 5, true, 0)),
        refuelEvent(refuel('r2', 1, 5, true, 200)),
        { kind: 'adjustment' as const, data: adjustment('a1', 2, 0.5, 201) },
      ],
      settings
    );

    // No instante 201 km o nivel foi corrigido para 0,5 L (abaixo do minimo
    // de 25% de 8 L). Encher com 9 L revela capacidade de ~9,5 L.
    const novo = refuel('r3', 3, 9, true, 201);
    const s = suggestCapacity(base, novo, settings);

    expect(s).not.toBeNull();
    expect(s!.suggestedLiters).toBeCloseTo(9.5, 2);
  });
});

describe('replay deterministico', () => {
  it('mesma entrada produz mesma saida', () => {
    const events: FuelEvent[] = [
      refuelEvent(refuel('r1', 0, 5, true, 0)),
      { kind: 'adjustment', data: adjustment('a1', 1, 3, 100) },
      refuelEvent(refuel('r2', 2, 8, true, 400)),
    ];

    expect(replay(events, S)).toEqual(replay(events, S));
  });

  it('ordena eventos por odometro, ignorando a ordem de insercao', () => {
    const foraDeOrdem: FuelEvent[] = [
      refuelEvent(refuel('r2', 2, 8, true, 400)),
      refuelEvent(refuel('r1', 0, 5, true, 0)),
    ];
    const emOrdem = [...foraDeOrdem].reverse();

    expect(replay(foraDeOrdem, S)).toEqual(replay(emOrdem, S));
  });

  it('ordena por odometro mesmo quando createdAt conflita', () => {
    // Caso real: o usuario edita um registro, entao a data pode conflituar com
    // o odometro. A ordem fisica do tanque manda.
    const eventos: FuelEvent[] = [
      refuelEvent(refuel('r1', 900, 5, true, 0)),
      refuelEvent(refuel('r2', 100, 5, true, 310)),
    ];

    const s = replay(eventos, S);
    // Ordenando por data (createdAt), o trecho viraria 400 - 0 = 400 km / 8 L.
    // Ordenando por odometro: 310 km / 5 L = 62 km/l.
    expect(s.fullTankOdometer).toBe(m(310));
    expect(s.calibrated[0]).toBeCloseTo(62, 6);
  });

  it('editar um registro recalcula tudo a partir do historico', () => {
    const comErro: FuelEvent[] = [
      refuelEvent(refuel('r1', 0, 5, true, 0)),
      refuelEvent(refuel('r2', 1, 5, true, 155)),
    ];
    // Corrigir 5 L para 10 L muda o consumo de 31 para 15,5 km/l.
    const corrigido: FuelEvent[] = [
      refuelEvent(refuel('r1', 0, 5, true, 0)),
      refuelEvent(refuel('r2', 1, 10, true, 155)),
    ];

    expect(replay(comErro, S).consumptionKmPerLiter).toBeCloseTo(31, 6);
    expect(replay(corrigido, S).consumptionKmPerLiter).toBeCloseTo(15.5, 6);
  });
});

describe('abastecimento parcial', () => {
  it('soma ao nivel sem recalibrar o consumo', () => {
    let s = replay(
      [
        refuelEvent(refuel('r1', 0, 5, true, 0)),
        refuelEvent(refuel('r2', 1, 5, true, 155)),
      ],
      S
    );
    const consumoAntes = s.consumptionKmPerLiter;

    // Em 155 km o tanque foi cheio (11,6 L). 200 km depois restam ~10,1 L.
    // Colocando 2 L o tanque estoraria, então o valor é limitado à capacidade —
    // o excedente simplesmente não coube, como na vida real.
    s = registerPartialRefuel(s, refuel('p1', 2, 2, false, 200), S);

    expect(s.consumptionKmPerLiter).toBe(consumoAntes);
    const semLimite = 11.6 - 45 / 31 + 2;
    expect(semLimite).toBeGreaterThan(S.tankCapacityLiters);
    expect(s.reference.litersAtPoint).toBe(S.tankCapacityLiters);
    // Parcial nao move a linha de base da calibracao.
    expect(s.fullTankOdometer).toBe(m(155));
  });

  it('soma ao nivel sem estourar quando ainda ha espaco', () => {
    let s = replay(
      [
        refuelEvent(refuel('r1', 0, 5, true, 0)),
        refuelEvent(refuel('r2', 1, 5, true, 155)),
      ],
      S
    );
    const consumoAntes = s.consumptionKmPerLiter;

    // 100 km depois do tanque cheio restam 11,6 - 100/31 = 8,37 L.
    // Colocar 2 L => 10,37 L, dentro da capacidade.
    s = registerPartialRefuel(s, refuel('p1', 2, 2, false, 255), S);

    const esperado = 11.6 - 100 / 31 + 2;
    expect(esperado).toBeLessThan(S.tankCapacityLiters);
    expect(s.reference.litersAtPoint).toBeCloseTo(esperado, 6);
    expect(s.consumptionKmPerLiter).toBe(consumoAntes);
  });

  it('nao deixa o nivel passar da capacidade', () => {
    let s = markFullTank(
      replay([refuelEvent(refuel('r1', 0, 5, true, 0))], S),
      m(0),
      S
    );
    s = registerPartialRefuel(s, refuel('p1', 1, 20, false, 0), S);

    expect(s.reference.litersAtPoint).toBe(S.tankCapacityLiters);
  });
});
