import type { LegKind } from '../model';

export function formatClock(seconds: number, forceHours = false): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(h > 0 || forceHours ? 2 : 1, '0');
  const ss = String(sec).padStart(2, '0');
  return h > 0 || forceHours ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export type Pace = { value: string; unit: string };

/** Swim per 100 m, bike km/h, run per km. Speed in m/s. */
export function formatPace(kind: LegKind, speed: number): Pace {
  if (kind === 'bike') return { value: speed > 0.5 ? (speed * 3.6).toFixed(1) : '—', unit: 'km/h' };
  if (kind === 'swim') return { value: speed > 0.2 ? formatClock(100 / speed) : '—', unit: '/100m' };
  return { value: speed > 0.5 ? formatClock(1000 / speed) : '—', unit: '/km' };
}

export function formatDistance(meters: number): { value: string; unit: string } {
  if (meters < 1000) return { value: String(Math.round(meters)), unit: 'm' };
  return { value: (meters / 1000).toFixed(meters < 10000 ? 2 : 1), unit: 'km' };
}
