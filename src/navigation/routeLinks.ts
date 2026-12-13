export type NavigationApp = 'google_maps' | 'waze' | 'other';

export type RouteDestination = {
  destination: string;
  /** Paradas intermediárias (ordem preservada). */
  waypoints?: string[];
  /** Partida opcional. Vazio/ausente = localização atual do aparelho. */
  origin?: string;
};

const enc = (value: string): string => encodeURIComponent(value.trim());

function cleanStops(waypoints: string[] | undefined): string[] {
  if (!waypoints) return [];
  return waypoints.map((w) => w.trim()).filter((w) => w.length > 0);
}

export function buildGoogleMapsRoute({ destination, waypoints, origin }: RouteDestination): string {
  const stops = cleanStops(waypoints);
  const from = origin?.trim() ? `&origin=${enc(origin)}` : '';
  const base = `https://www.google.com/maps/dir/?api=1&destination=${enc(destination)}&travelmode=driving${from}`;
  if (stops.length === 0) return base;
  // Google Maps aceita waypoints separados por "|"
  const wp = stops.map(enc).join('%7C');
  return `${base}&waypoints=${wp}`;
}

export function buildWazeRoute({ destination }: RouteDestination): string {
  // Waze não suporta múltiplas paradas via deep link público; usa apenas destino.
  return `https://waze.com/ul?q=${enc(destination)}&navigate=yes`;
}

export function buildGenericMapRoute({ destination }: RouteDestination): string {
  // geo: não tem suporte padrão para waypoints; usa destino.
  return `geo:0,0?q=${enc(destination)}`;
}

export function buildRouteUrl(app: NavigationApp, input: RouteDestination): string {
  switch (app) {
    case 'google_maps':
      return buildGoogleMapsRoute(input);
    case 'waze':
      return buildWazeRoute(input);
    case 'other':
      return buildGenericMapRoute(input);
  }
}

export function supportsWaypoints(app: NavigationApp): boolean {
  return app === 'google_maps';
}

export function waypointSupportNote(app: NavigationApp, stopCount: number): string | null {
  if (stopCount <= 0) return null;
  if (app === 'google_maps') return null;
  if (app === 'waze') {
    return 'O Waze não suporta paradas pelo link. Vamos abrir só o destino no Waze (ou use Google Maps para rota completa).';
  }
  return 'Este app recebe apenas o destino. Para usar paradas, escolha o Google Maps.';
}

export function navigationAppLabel(app: NavigationApp): string {
  switch (app) {
    case 'google_maps':
      return 'Google Maps';
    case 'waze':
      return 'Waze';
    case 'other':
      return 'Outro app';
  }
}

export const NAVIGATION_APPS: NavigationApp[] = ['google_maps', 'waze', 'other'];

export function isNavigationApp(value: string | null | undefined): value is NavigationApp {
  return value === 'google_maps' || value === 'waze' || value === 'other';
}
