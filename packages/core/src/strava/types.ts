// Shapes the /api/strava endpoints return. Trimmed from Strava's own payloads
// so the browser only gets what the picker and story need.

export type StravaMe =
  | { configured: false }
  | { configured: true; connected: false }
  | { configured: true; connected: true; name: string };

export type StravaActivity = {
  id: number;
  name: string;
  /** Strava sport_type, e.g. Swim, Ride, VirtualRide, Run, TrailRun. */
  sportType: string;
  /** ISO start time. */
  start: string;
  /** Wall-clock seconds, pauses included. */
  elapsed: number;
  /** Seconds in motion, pauses left out (Strava's moving time). */
  moving: number;
  /** Metres. */
  distance: number;
  startLatLng: [number, number] | null;
  endLatLng: [number, number] | null;
  /** Recorded with GPS. The start and end points can be blank even then, inside a privacy zone. */
  hasGps: boolean;
  avgHr: number | null;
  /** Recorded on a trainer or treadmill. */
  trainer: boolean;
  /** Recording device as Strava names it, e.g. "Garmin Forerunner 965". */
  device: string | null;
};

/** What the Progress image needs of an activity, from the same Strava list. */
export type ProgressActivity = {
  id: number;
  sportType: string;
  /** The athlete's own date and time at the start, without a zone: "2026-10-14T07:00:00". */
  startLocal: string;
  /** Metres. */
  distance: number;
  /** Recorded on a trainer or treadmill. */
  trainer: boolean;
  device: string | null;
  /** Strava's simplified route as an encoded polyline; null without GPS. */
  route: string | null;
};

export type StravaLap = {
  /** ISO start time. */
  start: string;
  /** Wall-clock seconds. */
  elapsed: number;
  /** Metres. */
  distance: number;
  /** m/s over moving time. */
  avgSpeed: number;
  avgHr: number | null;
  /** Null when Strava only estimated the power. */
  avgWatts: number | null;
  avgCadence: number | null;
};

/** Everything recorded during one activity: the streams plus the laps. */
export type StravaStreams = {
  /** Seconds since activity start. */
  time: number[];
  latlng: [number, number][] | null;
  /** Cumulative metres since activity start. */
  distance: number[] | null;
  heartrate: number[] | null;
  /** Smoothed speed in m/s. */
  velocity: number[] | null;
  watts: (number | null)[] | null;
  /** Metres above sea level. */
  altitude: number[] | null;
  laps: StravaLap[];
};
