import { describe, expect, it } from 'vitest';

import { fmtConsumption, fmtKm, fmtLiters, fmtOdometer, parseDecimal } from './format';

describe('parseDecimal', () => {
  it('aceita virgula (padrao pt-BR)', () => {
    expect(parseDecimal('11,6')).toBeCloseTo(11.6, 6);
    expect(parseDecimal('8,25')).toBeCloseTo(8.25, 6);
  });

  it('aceita ponto, para quem digita no teclado em ingles', () => {
    expect(parseDecimal('11.6')).toBeCloseTo(11.6, 6);
  });

  it('ignora espacos', () => {
    expect(parseDecimal('  7,5 ')).toBeCloseTo(7.5, 6);
  });

  it('devolve NaN para o que nao e numero', () => {
    expect(Number.isNaN(parseDecimal(''))).toBe(true);
    expect(Number.isNaN(parseDecimal('abc'))).toBe(true);
  });
});

describe('formatos', () => {
  it('usa virgula decimal', () => {
    expect(fmtLiters(4.25)).toBe('~4,3 L');
    expect(fmtKm(12.34)).toBe('12,3 km');
    expect(fmtConsumption(31.04)).toBe('31,0 km/l');
  });

  it('marca estimativa com "~"', () => {
    expect(fmtLiters(10).startsWith('~')).toBe(true);
  });

  it('odometro em km com uma casa', () => {
    expect(fmtOdometer(12345)).toBe('12,3 km');
    expect(fmtOdometer(0)).toBe('0,0 km');
  });
});
