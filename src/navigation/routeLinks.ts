export type NavigationApp = 'google_maps' | 'waze' | 'other';

export type RouteDestination = {
  destination: string;
};

const enc = (value: string): string => encodeURIComponent(value.trim());

export function buildGoogleMapsRoute({ destination }: RouteDestination): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${enc(destination)}&travelmode=driving`;
}

export function buildWazeRoute({ destination }: RouteDestination): string {
  return `https://waze.com/ul?q=${enc(destination)}&navigate=yes`;
}

export function buildGenericMapRoute({ destination }: RouteDestination): string {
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
