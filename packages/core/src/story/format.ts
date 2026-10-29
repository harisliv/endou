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

/** A GPS rep this close to a round number was meant to be it. */
const ROUND_TOLERANCE = 0.05;

const roundTo = (v: number, step: number) => {
  const r = Math.round(v / step) * step;
  return r > 0 && Math.abs(v - r) <= r * ROUND_TOLERANCE ? r : null;
};

/**
 * One rep as the athlete would name it: rounded to the distance it was meant to be ("400 m", "1 km",
 * "1.2 km"), or for rides and laps without distance to its time ("3:00").
 */
export function formatRep(kind: LegKind, distance: number, seconds: number): string {
  if (kind === 'bike' || distance < 1) {
    const s = seconds >= 60 ? (roundTo(seconds, 30) ?? Math.round(seconds / 5) * 5) : Math.round(seconds);
    return formatClock(s);
  }
  if (distance < 1000) return `${roundTo(distance, 100) ?? Math.round(distance / 10) * 10} m`;
  const km = (roundTo(distance, 500) ?? Math.round(distance / 100) * 100) / 1000;
  return `${Number.isInteger(km) ? km : km.toFixed(1)} km`;
}

/** A group of reps: "4 × 400 m", or just "1 km" for one. */
export function formatReps(kind: LegKind, count: number, distance: number, seconds: number): string {
  const rep = formatRep(kind, distance, seconds);
  return count > 1 ? `${count} × ${rep}` : rep;
}
