// Shapes the /api/strava endpoints return. Trimmed from Strava's own payloads
// so the browser only gets what the picker and story need.

export type StravaMe = { configured: false } | { configured: true; connected: false } | { configured: true; connected: true; name: string };

export type StravaActivity = {
  id: number;
  name: string;
  /** Strava sport_type, e.g. Swim, Ride, VirtualRide, Run, TrailRun. */
  sportType: string;
  /** ISO start time. */
  start: string;
  /** Wall-clock seconds, pauses included. */
  elapsed: number;
  /** Metres. */
  distance: number;
  startLatLng: [number, number] | null;
  endLatLng: [number, number] | null;
  avgHr: number | null;
};

export type StravaStreams = {
  /** Seconds since activity start. */
  time: number[];
  latlng: [number, number][] | null;
  /** Cumulative metres since activity start. */
  distance: number[] | null;
  heartrate: number[] | null;
  /** Smoothed speed in m/s. */
  velocity: number[] | null;
};
