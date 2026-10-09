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
};

export type Activity = {
  startTime: string;
  /** Total elapsed seconds. */
  duration: number;
  /** Metres. */
  distance: number;
  avgHr: number | null;
  maxHr: number | null;
  legs: Leg[];
  points: TrackPoint[];
  isMultisport: boolean;
  hasGps: boolean;
};

export const COLORS = {
  swim: '#38bdf8',
  transition: '#c3cad6',
  bike: '#fbbf24',
  run: '#a78bfa',
  other: '#a78bfa',
  hr: '#f43f5e',
  bg: '#0b0f17',
} as const;
