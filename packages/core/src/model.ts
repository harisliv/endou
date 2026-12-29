// Source-agnostic activity model. Strava is the only producer today; the native
// app's Apple Health / Health Connect import will produce the same shape.
// aggregator feed can produce the same shape later.

export type LegKind = 'swim' | 'transition' | 'bike' | 'run' | 'other';

export type Leg = {
  kind: LegKind;
  /** Display label: SWIM, T1, BIKE, T2, RUN, or the sport name. */
  label: string;
  /** Seconds since activity start. */
  start: number;
  end: number;
  /** Seconds in motion: the leg's time with its pauses left out. */
  moving: number;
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
  /** Metres above sea level, as recorded (barometric or GPS). */
  alt: number | null;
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
  /** Suggested from pace (`laps.ts`) until the athlete confirms or corrects it. */
  role: LapRole;
  /** Main laps only: which group of similar reps it belongs to (0 is A), suggested from distance like the role. */
  group: number | null;
};

/** A lap's step in the workout. Rest is any recovery between main laps, standing or jogged. */
export type LapRole = 'warmup' | 'main' | 'rest' | 'cooldown';

/** What the source says about where a single-sport activity happened; used to pre-tick the lap views. */
export type SceneHints = {
  pool?: boolean;
  indoor?: boolean;
  treadmill?: boolean;
  /** Laps of a track, told from the route, or a run without a route. */
  track?: boolean;
  /** A bike leg isolated from a swim-bike-run race. */
  triathlonBike?: boolean;
};

/** Where the data came from; drives the attribution the story must show. */
export type ActivitySource = {
  from: 'strava';
  /** Recording devices as the source names them, e.g. "Garmin Forerunner 965". */
  devices: string[];
};

export type Activity = {
  source: ActivitySource;
  startTime: string;
  /** Total elapsed seconds, pauses included: the length of the time axis. */
  duration: number;
  /** Seconds in motion, pauses left out: the time the athlete reads as theirs. */
  moving: number;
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

export function isTriathlon(activity: Activity): boolean {
  const sports = activity.legs.filter((leg) => leg.kind !== 'transition');
  return sports.length === 3 && sports[0].kind === 'swim' && sports[1].kind === 'bike' && sports[2].kind === 'run';
}

/** One leg of a multisport activity as a single-sport activity of its own, with time and distance from zero. */
export function legActivity(activity: Activity, index: number): Activity {
  const leg = activity.legs[index];
  const pts = activity.points.slice(leg.firstPoint, leg.lastPoint);
  const d0 = pts[0]?.dist ?? 0;
  const points = pts.map((p) => ({ ...p, t: p.t - leg.start, dist: p.dist - d0 }));
  const laps = activity.laps
    .filter((l) => l.start >= leg.start - 1 && l.end <= leg.end + 1)
    .map((l) => ({ ...l, start: l.start - leg.start, end: l.end - leg.start }));
  const hrs = points.map((p) => p.hr).filter((h): h is number => h !== null);
  return {
    source: activity.source,
    startTime: new Date(Date.parse(activity.startTime) + leg.start * 1000).toISOString(),
    duration: leg.end - leg.start,
    moving: leg.moving,
    distance: leg.distance,
    avgHr: leg.avgHr,
    maxHr: hrs.length ? Math.max(...hrs) : null,
    legs: [{ ...leg, start: 0, end: leg.end - leg.start, firstPoint: 0, lastPoint: points.length }],
    points,
    laps,
    hints: leg.kind === 'bike' && isTriathlon(activity) ? { triathlonBike: true } : {},
    isMultisport: false,
    hasGps: points.some((p) => p.lat !== null),
  };
}

/**
 * The moving-time clock `t` seconds into the activity, with its pauses spread evenly, so a clock that counts
 * up as the story plays ends on the moving time the totals show.
 */
export const movingAt = (activity: Activity, t: number) =>
  activity.duration > 0 ? (t * activity.moving) / activity.duration : t;

/**
 * Garmin's API brand guidelines require "Garmin [device model]" on every exported image of
 * Garmin-recorded data that reaches us through Strava (Strava API Policy 4.4), or just "Garmin"
 * when the model is unknown. Null when no Garmin device is involved.
 */
export function garminCredit(source: ActivitySource): string | null {
  if (source.from !== 'strava') return null;
  return garminDevices(source.devices).join(' · ') || null;
}

/** The Garmin devices among these, each once and named "Garmin [device model]". */
export function garminDevices(devices: string[]): string[] {
  const garmin = [...new Set(devices.filter((d) => /garmin/i.test(d)))];
  return garmin.map((d) => (/^garmin\b/i.test(d) ? d : `Garmin ${d}`));
}

/** First index whose t >= value. */
export function lowerBound(points: TrackPoint[], value: number): number {
  let lo = 0;
  let hi = points.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid].t < value) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
