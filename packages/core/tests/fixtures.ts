// Small hand-made Strava payloads and activities for the tests.

import type { Activity, TrackPoint } from '../src/model';
import type { StravaActivity, StravaStreams } from '../src/strava/types';

export function summary(over: Partial<StravaActivity> & Pick<StravaActivity, 'start' | 'elapsed'>): StravaActivity {
  return {
    moving: over.elapsed,
    id: 1,
    name: 'Activity',
    sportType: 'Run',
    distance: 0,
    startLatLng: null,
    endLatLng: null,
    hasGps: false,
    avgHr: null,
    trainer: false,
    device: null,
    ...over,
  };
}

/** One sample a second at a steady speed, optionally along a line of latitude from `lat0, lon0`. */
export function steady(seconds: number, speed: number, gps?: [number, number], hr = 150): StravaStreams {
  const time: number[] = [];
  const distance: number[] = [];
  for (let t = 0; t <= seconds; t++) {
    time.push(t);
    distance.push(t * speed);
  }
  return {
    time,
    latlng: gps ? distance.map((d) => [gps[0], gps[1] + d / 88_000] as [number, number]) : null,
    distance,
    heartrate: time.map(() => hr),
    velocity: time.map(() => speed),
    watts: null,
    altitude: null,
    laps: [],
  };
}

/** A single-run activity of `meters` at `speed`, one point a second, with optional altitudes per point. */
export function run(meters: number, speed: number, alt?: (i: number) => number): Activity {
  const n = Math.round(meters / speed);
  const points: TrackPoint[] = [];
  for (let i = 0; i <= n; i++) {
    points.push({ t: i, lat: null, lon: null, dist: i * speed, speed, hr: 140, watts: null, alt: alt ? alt(i) : null });
  }
  return {
    source: { from: 'strava', devices: [] },
    startTime: '2026-10-14T07:00:00.000Z',
    duration: n,
    moving: n,
    distance: n * speed,
    avgHr: 140,
    maxHr: 140,
    legs: [
      {
        kind: 'run',
        label: 'RUN',
        start: 0,
        end: n,
        moving: n,
        distance: n * speed,
        avgHr: 140,
        firstPoint: 0,
        lastPoint: n + 1,
      },
    ],
    points,
    laps: [],
    hints: {},
    isMultisport: false,
    hasGps: false,
  };
}
