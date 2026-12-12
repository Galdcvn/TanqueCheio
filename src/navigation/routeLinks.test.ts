import { describe, expect, it } from 'vitest';

import {
  buildGenericMapRoute,
  buildGoogleMapsRoute,
  buildRouteUrl,
  buildWazeRoute,
  isNavigationApp,
} from './routeLinks';

describe('routeLinks', () => {
  it('monta rota do Google Maps com destino codificado e modo direção', () => {
    expect(buildGoogleMapsRoute({ destination: 'Av. Paulista, 1000' })).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=Av.%20Paulista%2C%201000&travelmode=driving'
    );
  });

  it('monta rota do Waze com navegação automática', () => {
    expect(buildWazeRoute({ destination: 'Praça da Sé' })).toBe(
      'https://waze.com/ul?q=Pra%C3%A7a%20da%20S%C3%A9&navigate=yes'
    );
  });

  it('monta rota genérica geo', () => {
    expect(buildGenericMapRoute({ destination: 'Rua A, 10' })).toBe(
      'geo:0,0?q=Rua%20A%2C%2010'
    );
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
});
