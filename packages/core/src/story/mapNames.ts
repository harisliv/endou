// Which names the wireframe's map shows, as the athlete sets them in the options: how far from the route
// they reach, how many, and whether small hills, names in other scripts and names on the route line count.
// Plain data so a native app can share it; `wireLabels` in wire.ts applies it.

import type { TrackPoint } from '../model';

export type NameReach = 'route' | 'close' | 'near' | 'wide' | 'screen';

/** Each reach as a share of the route's longest side; the whole screen has no limit. */
export const NAME_REACHES: { id: NameReach; label: string; share: number }[] = [
  { id: 'route', label: 'Route', share: 0.03 },
  { id: 'close', label: 'Close', share: 0.08 },
  { id: 'near', label: 'Near', share: 0.15 },
  { id: 'wide', label: 'Wide', share: 0.3 },
  { id: 'screen', label: 'Screen', share: Infinity },
];

/** How many names at most; 0 shows none. */
export const NAME_COUNTS = [0, 2, 4, 6, 8] as const;

export type MapNames = {
  reach: NameReach;
  count: number;
  /** Peaks under `PEAK_MIN_M` too. */
  hills: boolean;
  /** Names with no Latin spelling in the map's data, such as Ιλισσός. */
  localScript: boolean;
  /** Let names sit on the route line instead of keeping clear of it. */
  overRoute: boolean;
};

export const DEFAULT_MAP_NAMES: MapNames = {
  reach: 'near',
  count: 4,
  hills: false,
  localScript: false,
  overRoute: false,
};

/** Mountains are named from this height up unless hills are on; every hill has a name in the tiles. */
export const PEAK_MIN_M = 300;

/** Latin-script text, so a Greek road number (Α6) counts as Greek. */
export const LATIN = /^[\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]+$/u;

/** A name in capitals as the map draws it; Greek capitals drop their accents, as Greek typesetting does. */
export function nameCaps(text: string): string {
  const caps = text.toUpperCase();
  return /\p{Script=Greek}/u.test(caps) ? caps.normalize('NFD').replace(/\p{M}/gu, '').normalize('NFC') : caps;
}

export const reachShare = (reach: NameReach) => NAME_REACHES.find((r) => r.id === reach)!.share;

export function validMapNames(raw: unknown): MapNames {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof MapNames, unknown>>;
  const d = DEFAULT_MAP_NAMES;
  const flag = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
  return {
    reach: NAME_REACHES.find((x) => x.id === r.reach)?.id ?? d.reach,
    count: NAME_COUNTS.find((c) => c === r.count) ?? d.count,
    hills: flag(r.hills, d.hills),
    localScript: flag(r.localScript, d.localScript),
    overRoute: flag(r.overRoute, d.overRoute),
  };
}

/** How far a reach goes on this route, in metres; null for the whole screen or a route without GPS. */
export function reachMeters(points: TrackPoint[], reach: NameReach): number | null {
  const share = reachShare(reach);
  if (!Number.isFinite(share)) return null;
  let [lat0, lat1, lon0, lon1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const p of points) {
    if (p.lat === null || p.lon === null) continue;
    lat0 = Math.min(lat0, p.lat);
    lat1 = Math.max(lat1, p.lat);
    lon0 = Math.min(lon0, p.lon);
    lon1 = Math.max(lon1, p.lon);
  }
  if (lat0 > lat1) return null;
  const north = (lat1 - lat0) * 110_574;
  const east = (lon1 - lon0) * 111_320 * Math.cos((((lat0 + lat1) / 2) * Math.PI) / 180);
  return share * Math.max(north, east);
}
