import FitParser from 'fit-file-parser';
import type { Activity, Leg, LegKind, TrackPoint } from '../model';

const SPEED_WINDOW_S = 15;

type FitRecord = {
  timestamp?: Date | string;
  position_lat?: number;
  position_long?: number;
  distance?: number;
  enhanced_speed?: number;
  speed?: number;
  heart_rate?: number;
};

type FitSession = {
  sport?: string;
  sub_sport?: string;
  start_time?: Date | string;
  total_elapsed_time?: number;
  total_distance?: number;
  avg_heart_rate?: number;
  max_heart_rate?: number;
};

function legKind(sport: string | undefined): LegKind {
  switch (sport) {
    case 'swimming':
      return 'swim';
    case 'transition':
      return 'transition';
    case 'cycling':
    case 'e_biking':
      return 'bike';
    case 'running':
    case 'walking':
    case 'hiking':
      return 'run';
    default:
      return 'other';
  }
}

const KIND_LABEL: Record<LegKind, string> = {
  swim: 'SWIM',
  transition: 'T',
  bike: 'BIKE',
  run: 'RUN',
  other: 'ACTIVITY',
};

const ms = (d: Date | string | undefined) => (d === undefined ? NaN : new Date(d).getTime());

export async function parseFit(buffer: ArrayBuffer): Promise<Activity> {
  const parser = new FitParser({
    force: true,
    speedUnit: 'm/s',
    lengthUnit: 'm',
    elapsedRecordField: true,
    mode: 'list',
  });
  const fit = await parser.parseAsync(buffer);
  const records = ((fit.records ?? []) as FitRecord[]).filter((r) => r.timestamp !== undefined);
  const sessions = ((fit.sessions ?? []) as FitSession[])
    .filter((s) => s.start_time !== undefined)
    .sort((a, b) => ms(a.start_time) - ms(b.start_time));

  if (records.length === 0) throw new Error('This FIT file has no recorded data points.');

  const t0 = Math.min(ms(records[0].timestamp), sessions.length ? ms(sessions[0].start_time) : Infinity);

  // Cumulative distance: some devices reset distance per multisport leg.
  let offset = 0;
  let prevRaw = 0;
  const points: TrackPoint[] = records.map((r) => {
    const raw = r.distance ?? prevRaw;
    if (raw < prevRaw - 1) offset += prevRaw;
    prevRaw = raw;
    const hasPos = typeof r.position_lat === 'number' && typeof r.position_long === 'number';
    return {
      t: (ms(r.timestamp) - t0) / 1000,
      lat: hasPos ? r.position_lat! : null,
      lon: hasPos ? r.position_long! : null,
      dist: raw + offset,
      speed: r.enhanced_speed ?? r.speed ?? 0,
      hr: typeof r.heart_rate === 'number' && r.heart_rate > 0 ? r.heart_rate : null,
    };
  });

  // Rolling-average speed from distance over a time window (smoother than FIT speed).
  let j = 0;
  for (let i = 0; i < points.length; i++) {
    while (j < i && points[i].t - points[j + 1].t >= SPEED_WINDOW_S) j++;
    const dt = points[i].t - points[j].t;
    if (dt >= 5) points[i].speed = Math.max(0, (points[i].dist - points[j].dist) / dt);
  }

  const lastT = points[points.length - 1].t;
  const sessionList: FitSession[] = sessions.length
    ? sessions
    : [{ sport: undefined, start_time: new Date(t0).toISOString(), total_elapsed_time: lastT, total_distance: points[points.length - 1].dist }];

  let transitions = 0;
  const legs: Leg[] = sessionList.map((s) => {
    const kind = legKind(s.sport);
    const start = (ms(s.start_time) - t0) / 1000;
    const end = start + (s.total_elapsed_time ?? 0);
    const label = kind === 'transition' ? `T${++transitions}` : kind === 'other' && s.sport ? s.sport.replace(/_/g, ' ').toUpperCase() : KIND_LABEL[kind];
    return {
      kind,
      label,
      start,
      end,
      distance: s.total_distance ?? 0,
      avgHr: s.avg_heart_rate ?? null,
      firstPoint: 0,
      lastPoint: 0,
    };
  });
  for (const leg of legs) {
    leg.firstPoint = lowerBound(points, leg.start);
    leg.lastPoint = Math.max(leg.firstPoint, lowerBound(points, leg.end));
  }
  legs[legs.length - 1].lastPoint = points.length;

  const hrs = points.map((p) => p.hr).filter((h): h is number => h !== null);
  const sessionAvgHr = (() => {
    const weighted = legs.filter((l) => l.avgHr !== null);
    const total = weighted.reduce((a, l) => a + (l.end - l.start), 0);
    return total > 0 ? Math.round(weighted.reduce((a, l) => a + l.avgHr! * (l.end - l.start), 0) / total) : null;
  })();

  return {
    startTime: new Date(t0).toISOString(),
    duration: Math.max(lastT, legs[legs.length - 1].end),
    distance: legs.reduce((a, l) => a + l.distance, 0),
    avgHr: sessionAvgHr ?? (hrs.length ? Math.round(hrs.reduce((a, b) => a + b, 0) / hrs.length) : null),
    maxHr: hrs.length ? Math.max(...hrs) : null,
    legs,
    points,
    isMultisport: legs.length > 1,
    hasGps: points.some((p) => p.lat !== null),
  };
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
