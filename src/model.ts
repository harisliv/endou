// Source-agnostic activity model. FIT upload is one producer; a Garmin or
// aggregator feed can produce the same shape later.

export type LegKind = 'swim' | 'transition' | 'bike' | 'run' | 'other';

export type Leg = {
  kind: LegKind;
  /** Display label: SWIM, T1, BIKE, T2, RUN, or the sport name. */
  label: string;
  /** Seconds since activity start. */
  start: number;
  end: number;
  /** Metres. */
  distance: number;
  avgHr: number | null;
  /** Index range into Activity.points, end exclusive. */
  firstPoint: number;
  lastPoint: number;
};

export type TrackPoint = {
  /** Seconds since activity start. */
  t: number;
  lat: number | null;
  lon: number | null;
  /** Cumulative metres since activity start. */
  dist: number;
  /** Rolling-average speed in m/s. */
  speed: number;
  hr: number | null;
  watts: number | null;
};

/** A lap as the watch recorded it: a workout step, a lap-button press or an auto-lap. */
export type Lap = {
  /** Seconds since activity start. */
  start: number;
  end: number;
  /** Metres. */
  distance: number;
  /** m/s, over moving time when the source knows it. */
  avgSpeed: number;
  avgHr: number | null;
  /** Only from a real power meter, never an estimate. */
  avgWatts: number | null;
  avgCadence: number | null;
  /** Rest covers no ground; easy is the clearly slower group (warm-up, recoveries). */
  effort: 'work' | 'easy' | 'rest';
};

/** What the source says about where a single-sport activity happened; used to pre-tick the lap views. */
export type SceneHints = {
  pool?: boolean;
  /** Metres, when the source records it (FIT does, Strava does not). */
  poolLength?: number;
  indoor?: boolean;
  track?: boolean;
};

/** Where the data came from; drives the attribution the story must show. */
export type ActivitySource = {
  from: 'strava' | 'fit';
  /** Recording devices as the source names them, e.g. "Garmin Forerunner 965". */
  devices: string[];
};

export type Activity = {
  source: ActivitySource;
  startTime: string;
  /** Total elapsed seconds. */
  duration: number;
  /** Metres. */
  distance: number;
  avgHr: number | null;
  maxHr: number | null;
  legs: Leg[];
  points: TrackPoint[];
  laps: Lap[];
  hints: SceneHints;
  isMultisport: boolean;
  hasGps: boolean;
};

/**
 * Garmin's API brand guidelines require "Garmin [device model]" on every exported image of
 * Garmin-recorded data that reaches us through Strava (Strava API Policy 4.4), or just "Garmin"
 * when the model is unknown. Null when no Garmin device is involved. FIT uploads are exempt:
 * they come from the athlete, not from a Garmin or Strava API.
 */
export function garminCredit(source: ActivitySource): string | null {
  if (source.from !== 'strava') return null;
  const garmin = [...new Set(source.devices.filter((d) => /garmin/i.test(d)))];
  if (garmin.length === 0) return null;
  return garmin.map((d) => (/^garmin\b/i.test(d) ? d : `Garmin ${d}`)).join(' · ');
}

export const COLORS = {
  swim: '#38bdf8',
  transition: '#c3cad6',
  bike: '#fbbf24',
  run: '#a78bfa',
  other: '#a78bfa',
  hr: '#f43f5e',
  bg: '#0b0f17',
} as const;
