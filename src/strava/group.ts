// Joins separate Strava activities (a swim, a ride, a run…) into one
// multisport Activity with synthesized transitions.

import type { Activity, Leg, LegKind, SceneHints, TrackPoint } from '../model';
import { classifyLaps, type RawLap } from '../laps';
import type { StravaActivity, StravaStreams } from './types';

/** Longest pause allowed between one activity ending and the next starting. */
export const MAX_GAP_S = 30 * 60;
/** Furthest the next activity may start from where the previous one ended. Loose because swim GPS drifts. */
export const MAX_JUMP_M = 2000;
/** Overlap tolerated, since watches are stopped and started by hand. */
const MAX_OVERLAP_S = 60;

export function legKindOf(sportType: string): LegKind {
  if (sportType === 'Swim') return 'swim';
  if (/Ride$|^Velomobile$|^Handcycle$/.test(sportType)) return 'bike';
  if (/Run$|^Walk$|^Hike$/.test(sportType)) return 'run';
  return 'other';
}

const KIND_LABEL: Record<Exclude<LegKind, 'transition' | 'other'>, string> = { swim: 'SWIM', bike: 'BIKE', run: 'RUN' };

/** "StandUpPaddling" -> "STAND UP PADDLING". */
export function sportLabel(sportType: string): string {
  const kind = legKindOf(sportType);
  if (kind !== 'other' && kind !== 'transition') return KIND_LABEL[kind];
  return sportType.replace(/([a-z])([A-Z])/g, '$1 $2').toUpperCase();
}

const startMs = (a: StravaActivity) => Date.parse(a.start);
const endMs = (a: StravaActivity) => startMs(a) + a.elapsed * 1000;
export const byStart = (a: StravaActivity, b: StravaActivity) => startMs(a) - startMs(b);

/** Why these activities cannot form one story, or null when they can. */
export function chainProblem(activities: StravaActivity[]): string | null {
  const sorted = [...activities].sort(byStart);
  for (let i = 1; i < sorted.length; i++) {
    const a = sorted[i - 1];
    const b = sorted[i];
    const gap = (startMs(b) - endMs(a)) / 1000;
    if (gap < -MAX_OVERLAP_S) return 'Overlaps in time';
    if (gap > MAX_GAP_S) return `More than ${MAX_GAP_S / 60} min apart`;
    if (a.endLatLng && b.startLatLng) {
      const d = haversine(a.endLatLng, b.startLatLng);
      if (d > MAX_JUMP_M) return `Starts ${(d / 1000).toFixed(1)} km away`;
    }
  }
  return null;
}

export type Part = { summary: StravaActivity; streams: StravaStreams };

export function buildActivity(parts: Part[]): Activity {
  const sorted = [...parts].sort((x, y) => byStart(x.summary, y.summary));
  const t0 = startMs(sorted[0].summary);
  const points: TrackPoint[] = [];
  const legs: Leg[] = [];
  const laps: RawLap[] = [];
  let distOffset = 0;
  let transitions = 0;

  for (const part of sorted) {
    const { summary } = part;
    const streams = withLapStreams(part);
    if (streams.time.length === 0) throw new Error(`"${summary.name}" has no recorded data.`);
    const offset = (startMs(summary) - t0) / 1000;
    const prev = legs[legs.length - 1];
    let transition: Leg | null = null;
    if (prev && offset > prev.end) {
      transition = { kind: 'transition', label: `T${++transitions}`, start: prev.end, end: offset, distance: 0, avgHr: null, firstPoint: 0, lastPoint: 0 };
      legs.push(transition);
    } else if (prev) {
      prev.end = offset; // Small overlap: let the next activity win.
    }

    const first = points.length;
    const lastT = points.length ? points[points.length - 1].t : -Infinity;
    streams.time.forEach((time, k) => {
      const ll = streams.latlng?.[k];
      const hr = streams.heartrate?.[k];
      const w = streams.watts?.[k];
      const alt = streams.altitude?.[k];
      points.push({
        t: Math.max(lastT, offset + time),
        lat: ll ? ll[0] : null,
        lon: ll ? ll[1] : null,
        dist: distOffset + (streams.distance?.[k] ?? 0),
        speed: streams.velocity?.[k] ?? 0,
        hr: typeof hr === 'number' && hr > 0 ? hr : null,
        watts: typeof w === 'number' ? w : null,
        alt: typeof alt === 'number' ? alt : null,
      });
    });
    for (const lap of streams.laps) {
      const start = (Date.parse(lap.start) - t0) / 1000;
      laps.push({
        start,
        end: start + lap.elapsed,
        distance: lap.distance,
        avgSpeed: lap.avgSpeed,
        avgHr: lap.avgHr === null ? null : Math.round(lap.avgHr),
        avgWatts: lap.avgWatts === null ? null : Math.round(lap.avgWatts),
        avgCadence: lap.avgCadence === null ? null : Math.round(lap.avgCadence),
      });
    }
    // The transition is drawn as a connector from the previous track's last point to this one's first.
    if (transition) {
      transition.firstPoint = Math.max(0, first - 1);
      transition.lastPoint = first + 1;
    }

    legs.push({
      kind: legKindOf(summary.sportType),
      label: sportLabel(summary.sportType),
      start: offset,
      end: offset + summary.elapsed,
      distance: summary.distance,
      avgHr: summary.avgHr === null ? null : Math.round(summary.avgHr),
      firstPoint: first,
      lastPoint: points.length,
    });
    distOffset += summary.distance;
  }

  const hrs = points.map((p) => p.hr).filter((h): h is number => h !== null);
  const withHr = legs.filter((l) => l.avgHr !== null);
  const hrTime = withHr.reduce((a, l) => a + (l.end - l.start), 0);

  return {
    source: { from: 'strava', devices: sorted.map((p) => p.summary.device).filter((d): d is string => !!d) },
    startTime: new Date(t0).toISOString(),
    duration: legs[legs.length - 1].end,
    distance: legs.reduce((a, l) => a + l.distance, 0),
    avgHr: hrTime > 0 ? Math.round(withHr.reduce((a, l) => a + l.avgHr! * (l.end - l.start), 0) / hrTime) : null,
    maxHr: hrs.length ? Math.max(...hrs) : null,
    legs,
    points,
    laps: classifyLaps(laps.sort((a, b) => a.start - b.start)),
    hints: sorted.length === 1 ? hintsFor(sorted[0]) : {},
    isMultisport: legs.length > 1,
    hasGps: points.some((p) => p.lat !== null),
  };
}

/**
 * Strava returns every stream empty when the athlete hides the whole map, e.g. a track session
 * inside a privacy zone (we ask for activity:read, so hidden points never reach us). The laps
 * still arrive, so rebuild coarse streams from them: one sample at each lap's start and end.
 */
function withLapStreams({ summary, streams }: Part): StravaStreams {
  if (streams.time.length > 0 || streams.laps.length === 0) return streams;
  const laps = [...streams.laps].sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const out: StravaStreams = { time: [], latlng: null, distance: [], heartrate: null, velocity: [], watts: null, altitude: null, laps: streams.laps };
  if (laps.some((l) => l.avgHr !== null)) out.heartrate = [];
  if (laps.some((l) => l.avgWatts !== null)) out.watts = [];
  let dist = 0;
  let last = 0;
  for (const lap of laps) {
    const start = Math.max(last, (Date.parse(lap.start) - startMs(summary)) / 1000);
    last = start + lap.elapsed;
    for (const [t, d] of [[start, dist], [last, dist + lap.distance]]) {
      out.time.push(t);
      out.distance!.push(d);
      out.velocity!.push(lap.avgSpeed);
      out.heartrate?.push(Math.round(lap.avgHr ?? 0));
      out.watts?.push(lap.avgWatts);
    }
    dist += lap.distance;
  }
  return out;
}

/** Strava has no pool flag, but a swim without GPS is a pool swim. */
function hintsFor({ summary, streams }: Part): SceneHints {
  const kind = legKindOf(summary.sportType);
  const gps = !!streams.latlng?.length;
  return {
    pool: kind === 'swim' && !gps,
    indoor: kind === 'bike' && (summary.trainer || summary.sportType === 'VirtualRide' || !gps),
    treadmill: kind === 'run' && (summary.trainer || summary.sportType === 'VirtualRun' || !gps),
  };
}

function haversine([lat1, lon1]: [number, number], [lat2, lon2]: [number, number]): number {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}
