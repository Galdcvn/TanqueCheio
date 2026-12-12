import { describe, expect, it } from 'vitest';

import {
  makeRouteKey,
  parseRouteHistory,
  recordRoute,
  removeRoute,
  routeLabel,
  serializeRouteHistory,
  toggleFavorite,
} from './routeHistory';

describe('routeHistory', () => {
  it('parseia histórico inválido com segurança', () => {
    expect(parseRouteHistory(null)).toEqual([]);
    expect(parseRouteHistory('')).toEqual([]);
    expect(parseRouteHistory('{')).toEqual([]);
    expect(parseRouteHistory('{"a":1}')).toEqual([]);
  });

  it('serializa e parseia rotas', () => {
    const entries = [
      { id: '1', destination: 'Casa', waypoints: ['Posto'], savedAt: 100, favorite: true, name: 'Casa' },
    ];
    expect(parseRouteHistory(serializeRouteHistory(entries))).toEqual(entries);
  });

  it('grava recente e deduplica pela mesma rota', () => {
    const a = recordRoute([], { destination: 'Av. Paulista, 1000', waypoints: [] }, 1000);
    expect(a).toHaveLength(1);
    const b = recordRoute(a, { destination: 'av. paulista, 1000', waypoints: [] }, 2000);
    expect(b).toHaveLength(1);
    expect(b[0].savedAt).toBe(2000);
  });

  it('mantém favoritos e limita recentes', () => {
    let entries = recordRoute([], { destination: 'Fav', waypoints: [] }, 1);
    entries = toggleFavorite(entries, entries[0].id, 'Meu fav');
    for (let i = 0; i < 12; i++) {
      entries = recordRoute(entries, { destination: `Lugar ${i}`, waypoints: [] }, 100 + i, 10);
    }
    expect(entries.some((e) => e.favorite && e.destination === 'Fav')).toBe(true);
    const nonFav = entries.filter((e) => !e.favorite);
    expect(nonFav.length).toBe(10);
  });

  it('remove rota', () => {
    const entries = recordRoute([], { destination: 'A', waypoints: [] }, 1);
    expect(removeRoute(entries, entries[0].id)).toEqual([]);
  });

  it('monta rótulo com paradas', () => {
    expect(
      routeLabel({ id: '1', destination: 'Centro', waypoints: ['Parada 1'], savedAt: 1, favorite: false })
    ).toBe('Centro (+1 parada)');
    expect(
      routeLabel({ id: '1', destination: 'Centro', waypoints: ['A', 'B'], savedAt: 1, favorite: true, name: 'Trabalho' })
    ).toBe('Trabalho (+2 paradas)');
  });

  it('gera chave estável por destino+paradas', () => {
    expect(makeRouteKey({ destination: 'A', waypoints: ['B'] })).toBe(makeRouteKey({ destination: ' a ', waypoints: [' b '] }));
  });
});
