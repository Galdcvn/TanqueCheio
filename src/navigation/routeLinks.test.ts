import { describe, expect, it } from 'vitest';

import {
  buildGenericMapRoute,
  buildGoogleMapsRoute,
  buildRouteUrl,
  buildWazeRoute,
  isNavigationApp,
  supportsWaypoints,
  waypointSupportNote,
} from './routeLinks';

describe('routeLinks', () => {
  it('monta rota do Google Maps com destino codificado e modo direção', () => {
    expect(buildGoogleMapsRoute({ destination: 'Av. Paulista, 1000' })).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=Av.%20Paulista%2C%201000&travelmode=driving'
    );
  });

  it('monta rota do Google Maps com paradas na ordem', () => {
    expect(
      buildGoogleMapsRoute({ destination: 'Praça da Sé', waypoints: ['Av. Paulista, 1000', 'Pinheiros SP'] })
    ).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=Pra%C3%A7a%20da%20S%C3%A9&travelmode=driving&waypoints=Av.%20Paulista%2C%201000%7CPinheiros%20SP'
    );
  });

  it('inclui a partida no Google Maps quando informada', () => {
    expect(buildGoogleMapsRoute({ destination: 'Destino', origin: 'Rua A, 10' })).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=Destino&travelmode=driving&origin=Rua%20A%2C%2010'
    );
    expect(buildGoogleMapsRoute({ destination: 'Destino', origin: '   ' })).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=Destino&travelmode=driving'
    );
  });

  it('ignora paradas vazias no Google Maps', () => {
    expect(buildGoogleMapsRoute({ destination: 'Destino', waypoints: ['  ', 'Parada 1', ''] })).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=Destino&travelmode=driving&waypoints=Parada%201'
    );
  });

  it('monta rota do Waze com navegação automática (sem paradas)', () => {
    expect(buildWazeRoute({ destination: 'Praça da Sé' })).toBe(
      'https://waze.com/ul?q=Pra%C3%A7a%20da%20S%C3%A9&navigate=yes'
    );
  });

  it('monta rota genérica geo', () => {
    expect(buildGenericMapRoute({ destination: 'Rua A, 10' })).toBe('geo:0,0?q=Rua%20A%2C%2010');
  });

  it('seleciona builder por app', () => {
    expect(buildRouteUrl('google_maps', { destination: 'X' })).toContain('google.com/maps/dir');
    expect(buildRouteUrl('waze', { destination: 'X' })).toContain('waze.com/ul');
    expect(buildRouteUrl('other', { destination: 'X' })).toContain('geo:0,0');
  });

  it('valida app conhecido', () => {
    expect(isNavigationApp('google_maps')).toBe(true);
    expect(isNavigationApp('waze')).toBe(true);
    expect(isNavigationApp('other')).toBe(true);
    expect(isNavigationApp('maps')).toBe(false);
    expect(isNavigationApp(null)).toBe(false);
  });

  it('indica suporte a paradas e nota de fallback', () => {
    expect(supportsWaypoints('google_maps')).toBe(true);
    expect(supportsWaypoints('waze')).toBe(false);
    expect(supportsWaypoints('other')).toBe(false);

    expect(waypointSupportNote('google_maps', 2)).toBeNull();
    expect(waypointSupportNote('waze', 0)).toBeNull();
    expect(waypointSupportNote('waze', 1)).toContain('Waze');
    expect(waypointSupportNote('other', 1)).toContain('destino');
  });
});
