import type { RouteDestination } from './routeLinks';

export type SavedRoute = {
  id: string;
  destination: string;
  waypoints: string[];
  savedAt: number;
  favorite: boolean;
  name?: string;
};

const MAX_RECENTS = 10;

function cleanText(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

export function normalizePlace(place: RouteDestination): { destination: string; waypoints: string[] } {
  return {
    destination: cleanText(place.destination),
    waypoints: (place.waypoints ?? []).map(cleanText).filter((w) => w.length > 0),
  };
}

export function makeRouteKey(place: RouteDestination): string {
  const n = normalizePlace(place);
  return JSON.stringify([n.destination.toLowerCase(), ...n.waypoints.map((w) => w.toLowerCase())]);
}

function makeId(now: number): string {
  return `r_${now}_${Math.random().toString(36).slice(2, 8)}`;
}

export function parseRouteHistory(raw: string | null | undefined): SavedRoute[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const out: SavedRoute[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const r = item as Record<string, unknown>;
      const destination = typeof r.destination === 'string' ? cleanText(r.destination) : '';
      if (!destination) continue;
      const waypoints = Array.isArray(r.waypoints)
        ? r.waypoints.filter((w): w is string => typeof w === 'string').map(cleanText).filter(Boolean)
        : [];
      const savedAt = typeof r.savedAt === 'number' && Number.isFinite(r.savedAt) ? r.savedAt : 0;
      const favorite = r.favorite === true;
      const name = typeof r.name === 'string' && cleanText(r.name) ? cleanText(r.name) : undefined;
      const id = typeof r.id === 'string' && r.id ? r.id : makeId(savedAt || Date.now());
      out.push({ id, destination, waypoints, savedAt, favorite, name });
    }
    return out;
  } catch {
    return [];
  }
}

export function serializeRouteHistory(entries: SavedRoute[]): string {
  return JSON.stringify(entries);
}

export function recordRoute(
  entries: SavedRoute[],
  place: RouteDestination,
  now: number,
  maxRecents = MAX_RECENTS
): SavedRoute[] {
  const normalized = normalizePlace(place);
  if (!normalized.destination) return entries;
  const key = makeRouteKey(normalized);
  const existing = entries.find((e) => makeRouteKey(e) === key);

  const next: SavedRoute = {
    id: existing?.id ?? makeId(now),
    destination: normalized.destination,
    waypoints: normalized.waypoints,
    savedAt: now,
    favorite: existing?.favorite ?? false,
    name: existing?.name,
  };

  const without = entries.filter((e) => makeRouteKey(e) !== key);
  const merged = [next, ...without];

  // keep all favorites + up to maxRecents non-favorites (most recent)
  const favorites = merged.filter((e) => e.favorite);
  const recents = merged.filter((e) => !e.favorite).slice(0, maxRecents);
  return [...favorites, ...recents].sort((a, b) => b.savedAt - a.savedAt);
}

export function toggleFavorite(entries: SavedRoute[], id: string, name?: string): SavedRoute[] {
  return entries.map((e) => {
    if (e.id !== id) return e;
    const favorite = !e.favorite;
    return {
      ...e,
      favorite,
      name: favorite ? (name?.trim() || e.name || undefined) : e.name,
    };
  });
}

export function removeRoute(entries: SavedRoute[], id: string): SavedRoute[] {
  return entries.filter((e) => e.id !== id);
}

export function routeLabel(entry: SavedRoute): string {
  const base = entry.name?.trim() || entry.destination;
  if (entry.waypoints.length === 0) return base;
  return `${base} (+${entry.waypoints.length} parada${entry.waypoints.length > 1 ? 's' : ''})`;
}