// The Progress image: one sport over a period of at most three months, as a full-screen grid with one slot per
// activity: its date, its drawing and its kilometres. Dates are plain "YYYY-MM-DD" strings in the athlete's own time.

import { garminDevices } from '../model';
import { legKindOf } from '../strava/group';
import type { ProgressActivity } from '../strava/types';

export type ProgressSport = 'bike' | 'run' | 'swim';
export const PROGRESS_SPORTS: { id: ProgressSport; label: string; plural: string }[] = [
  { id: 'bike', label: 'Ride', plural: 'rides' },
  { id: 'run', label: 'Run', plural: 'runs' },
  { id: 'swim', label: 'Swim', plural: 'swims' },
];

/** The sport's own activities. Walks and hikes count as runs elsewhere in endou, but not in a picture of runs. */
export function progressSportOf(sportType: string): ProgressSport | null {
  if (sportType === 'Walk' || sportType === 'Hike') return null;
  const kind = legKindOf(sportType);
  return kind === 'bike' || kind === 'run' || kind === 'swim' ? kind : null;
}

// ---- Period ----

export type PeriodUnit = 'week' | 'month' | 'quarter' | 'dates';
/** Both days included. */
export type Period = { from: string; to: string };
export const MAX_MONTHS = 3;

const utc = (day: string) => new Date(`${day}T00:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);

export function addDays(day: string, n: number): string {
  const d = utc(day);
  d.setUTCDate(d.getUTCDate() + n);
  return iso(d);
}

/** First day of the month `n` months away from the day's own. */
export const monthStart = (day: string, n = 0): string => {
  const d = utc(day);
  return iso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1)));
};

/** The week (Monday to Sunday), month, or three months ending with the month, that `day` is in. */
export function periodAt(unit: Exclude<PeriodUnit, 'dates'>, day: string): Period {
  if (unit === 'week') {
    const from = addDays(day, -((utc(day).getUTCDay() + 6) % 7));
    return { from, to: addDays(from, 6) };
  }
  return { from: monthStart(day, unit === 'month' ? 0 : 1 - MAX_MONTHS), to: addDays(monthStart(day, 1), -1) };
}

/** The same kind of period just before (-1) or after (1) this one. */
export function stepPeriod(unit: Exclude<PeriodUnit, 'dates'>, { from, to }: Period, dir: -1 | 1): Period {
  if (dir > 0 && unit === 'quarter') return periodAt(unit, monthStart(to, MAX_MONTHS));
  return periodAt(unit, addDays(dir < 0 ? from : to, dir));
}

/** The last day a period starting on `from` may have, so that it is three months: 15 October to 14 January. */
export function lastDay(from: string): string {
  const next = monthStart(from, MAX_MONTHS);
  const end = addDays(monthStart(next, 1), -1);
  // 30 November to the end of February, which has no 30th.
  return from.slice(8) > end.slice(8) ? end : addDays(next, +from.slice(8) - 2);
}

/** Picked dates with one end moved: the other end follows to keep the order and the three months. */
export function movePeriod(p: Period, end: 'from' | 'to', day: string): Period {
  if (end === 'from') return { from: day, to: p.to < day ? day : p.to > lastDay(day) ? lastDay(day) : p.to };
  let from = p.from > day ? day : p.from;
  if (day > lastDay(from)) {
    from = monthStart(day, -MAX_MONTHS);
    while (day > lastDay(from)) from = addDays(from, 1);
  }
  return { from, to: day };
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** "October 2026", "August – October 2026", "28 Dec – 3 Jan 2027". */
export function periodLabel({ from, to }: Period): string {
  const [a, b] = [from, to].map((d) => ({ y: d.slice(0, 4), m: MONTHS[+d.slice(5, 7) - 1], d: +d.slice(8) }));
  const whole = from === monthStart(from) && addDays(to, 1) === monthStart(to, 1);
  if (whole && a.m === b.m && a.y === b.y) return `${a.m} ${a.y}`;
  if (whole) return `${a.m}${a.y === b.y ? '' : ` ${a.y}`} – ${b.m} ${b.y}`;
  return `${a.d} ${a.m.slice(0, 3)} – ${b.d} ${b.m.slice(0, 3)} ${b.y}`;
}

/**
 * The months still to ask Strava for, oldest first: the period's latest missing month and the two before it, so
 * stepping back month by month asks once every three months. Null when the whole period is loaded.
 */
export function missingMonths({ from, to }: Period, loaded: { has(month: string): boolean }): string[] | null {
  for (let m = monthStart(to); m >= monthStart(from); m = monthStart(m, -1))
    if (!loaded.has(m)) return [monthStart(m, -2), monthStart(m, -1), m].filter((x) => !loaded.has(x));
  return null;
}

// ---- Styles ----

export type ProgressStyle = {
  id: string;
  name: string;
  bg: string;
  tile: string;
  ink: string;
  /** The credit line. */
  soft: string;
  date: string;
  /** Drawings, one colour per month. */
  months: [string, string, string];
};

const NAVY = '#14247F';
export const PROGRESS_STYLES: ProgressStyle[] = [
  {
    id: 'blue',
    name: 'Blue',
    bg: '#1F35C7',
    tile: '#2C43D8',
    ink: '#FFFFFF',
    soft: '#D3D9FF',
    date: '#FFD83D',
    months: ['#FFA6CF', '#7DEBE4', '#FF9A62'],
  },
  {
    id: 'yellow',
    name: 'Yellow',
    bg: '#FFD83D',
    tile: '#FFE57A',
    ink: NAVY,
    soft: NAVY,
    date: '#C42B12',
    months: ['#1F35C7', '#0B6B4F', '#7A2A9E'],
  },
  {
    id: 'aqua',
    name: 'Aqua',
    bg: '#7DEBE4',
    tile: '#A6F3EE',
    ink: NAVY,
    soft: NAVY,
    date: '#C42B12',
    months: ['#1F35C7', '#7A2A9E', '#0B6B4F'],
  },
];

/** Each sport opens in its own style. */
export const SPORT_STYLE: Record<ProgressSport, string> = { run: 'blue', bike: 'yellow', swim: 'aqua' };

// ---- Drawings: polylines around the origin, in pixels ----

type Pt = [number, number];
type Drawing = Pt[][];

/** Google's encoded polyline format, which Strava uses, to [lat, lng] pairs. */
export function decodePolyline(text: string): Pt[] {
  const out: Pt[] = [];
  let i = 0;
  let lat = 0;
  let lng = 0;
  const next = () => {
    let bits = 0;
    let shift = 0;
    let byte: number;
    do {
      byte = text.charCodeAt(i++) - 63;
      bits |= (byte & 31) << shift;
      shift += 5;
    } while (byte >= 32 && i < text.length);
    return bits & 1 ? ~(bits >> 1) : bits >> 1;
  };
  while (i < text.length) {
    lat += next();
    lng += next();
    out.push([lat / 1e5, lng / 1e5]);
  }
  return out;
}

const boxOf = (pts: Pt[]) => {
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  return { x0, x1, y0, y1 };
};

/** Shorter than this across, a GPS trace is a recording that never went anywhere. */
const MIN_ROUTE_M = 30;
/** The route north up in metres, or null when there is none to draw. */
function routeOf(a: ProgressActivity): Pt[] | null {
  const pts = a.route ? decodePolyline(a.route) : [];
  if (pts.length < 2) return null;
  const k = Math.cos((pts[0][0] * Math.PI) / 180);
  // Measured from the start, the short way round, so a route over the date line stays whole.
  const east = (lng: number) => ((((lng - pts[0][1] + 180) % 360) + 360) % 360) - 180;
  const flat = pts.map(([lat, lng]): Pt => [east(lng) * k * 111_320, -lat * 111_320]);
  const b = boxOf(flat);
  return Math.max(b.x1 - b.x0, b.y1 - b.y0) < MIN_ROUTE_M ? null : flat;
}

/**
 * Laps of a 400 m track: an oval 177 m by 93 m, so every point is 36 to 89 m from the middle, with some room for GPS.
 * Hill repeats cross the middle, and a jog there and back goes further out: those keep their own route.
 */
function isTrack(route: Pt[], distance: number): boolean {
  const b = boxOf(route);
  if (distance < 1200 || Math.max(b.x1 - b.x0, b.y1 - b.y0) > 230) return false;
  const mid = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
  const away = dense(route, 10).map(([x, y]) => Math.hypot(x - mid[0], y - mid[1]));
  const [near, far] = [Math.min(...away), Math.max(...away)];
  return near > 22 && near < 55 && far > 70 && far < 115;
}

/** An arc of a circle around (cx, cy), in degrees, clockwise on screen. */
const arc = (cx: number, cy: number, r: number, from: number, to: number): Pt[] => {
  const n = Math.max(8, Math.ceil(Math.abs(to - from) / 8));
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = ((from + ((to - from) * i) / n) * Math.PI) / 180;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  });
};

/** A stadium, `w` and `h` from its centre to its edges. */
const stadium = (w: number, h: number, y = 0): Pt[] => [
  ...arc(w - h, y, h, -90, 90),
  ...arc(h - w, y, h, 90, 270),
  [w - h, y - h],
];

/**
 * What a slot draws, as a function of its box and stroke: the route, or a simple figure when there is none (lengths
 * of a pool, a treadmill, a bike wheel) or when it is laps of a track. Longer rides and runs draw a little larger.
 */
function drawingOf(a: ProgressActivity, sport: ProgressSport): (box: number, stroke: number) => Drawing {
  // A virtual ride's GPS is a road in a game.
  const route = a.trainer || a.sportType.startsWith('Virtual') ? null : routeOf(a);
  const km = a.distance / 1000;
  if (route) {
    const b = boxOf(route);
    const long = Math.max(b.x1 - b.x0, b.y1 - b.y0);
    if (sport === 'run' && isTrack(route, a.distance))
      return (box, sw) => [stadium(box * 0.5, box * 0.3), stadium(box * 0.5 - sw * 2.3, box * 0.3 - sw * 2.3)];
    const size = sport === 'bike' ? 0.75 + km / 300 : sport === 'run' ? 0.72 + km / 70 : 0.9;
    const [cx, cy] = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
    return (box) => {
      const k = (box * Math.min(1, size)) / long;
      return [route.map(([x, y]): Pt => [(x - cx) * k, (y - cy) * k])];
    };
  }
  if (sport === 'swim') {
    const rows = Math.min(8, Math.max(2, Math.round(km * 2) + 1));
    return (box) => {
      const w = box * 0.43;
      const g = (box * 0.69) / rows;
      const pts: Pt[] = [[-w, (-g * rows) / 2]];
      for (let i = 0; i <= rows; i++) {
        const y = g * (i - rows / 2);
        const right = i % 2 === 0;
        pts.push([right ? w : -w, y]);
        if (i < rows) pts.push(...arc(right ? w : -w, y + g / 2, g / 2, -90, right ? 90 : -270));
      }
      return [pts];
    };
  }
  if (sport === 'bike') return (box) => [arc(0, 0, box * 0.4, 0, 360), arc(0, 0, box * 0.11, 0, 360)];
  return (box) => {
    const s = box * 0.9;
    return [
      stadium(s * 0.5, s * 0.09, s * 0.26),
      [
        [s * 0.31, s * 0.17],
        [s * 0.4, -s * 0.36],
        [s * 0.15, -s * 0.36],
      ],
    ];
  };
}

/** Extra points so that none are further apart than `step`, for checking what a line passes over. */
function dense(line: Pt[], step: number): Pt[] {
  const out: Pt[] = [line[0]];
  for (let i = 1; i < line.length; i++) {
    const [[x0, y0], [x1, y1]] = [line[i - 1], line[i]];
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / step));
    for (let j = 1; j <= n; j++) out.push([x0 + ((x1 - x0) * j) / n, y0 + ((y1 - y0) * j) / n]);
  }
  return out;
}

const pathOf = (line: Pt[], dx: number, dy: number) =>
  `M${line.map(([x, y]) => `${(x + dx).toFixed(1)} ${(y + dy).toFixed(1)}`).join('L')}`;

// ---- Layout ----

/** The slots fill the frame down to the credit line. */
const FRAME = { x: 32, y: 36, w: 1016, h: 1808 };
/** More slots than this and the dates no longer fit in them. */
export const MAX_SLOTS = 150;

export type ProgressSlot = {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Corner radius. */
  r: number;
  date: { text: string; x: number; y: number; size: number };
  /** Kilometres to one decimal, or null when Strava has no distance. */
  km: string | null;
  kmSize: number;
  paths: string[];
  stroke: number;
  /** Which of the style's month colours draws it. */
  color: number;
};

export type ProgressLayout = { slots: ProgressSlot[]; credit: { text: string; size: number } };

/** How many slots go in each row, and their size, for the largest drawings with rows that all reach both edges. */
function rowsFor(n: number) {
  let best = { rows: 1, gap: 0, w: 0, h: 0, label: 0, score: -1 };
  for (let rows = 1; rows <= Math.min(n, 14); rows++) {
    const cols = Math.ceil(n / rows);
    const gap = cols <= 3 ? 18 : cols <= 5 ? 14 : 10;
    const w = (FRAME.w - (cols - 1) * gap) / cols;
    const h = (FRAME.h - (rows - 1) * gap) / rows;
    const label = Math.max(24, Math.min(Math.max(54, w * 0.108), w * 0.2, h * 0.16));
    const empty = (cols * rows - n) / (cols * rows);
    const score = Math.min(w, h - label * 2) * (1 - empty * 0.3) * Math.min(1, (1.7 * w) / h);
    if (score > best.score) best = { rows, gap, w, h, label, score };
  }
  const { rows } = best;
  return { ...best, counts: Array.from({ length: rows }, (_, i) => Math.floor(n / rows) + (i < n % rows ? 1 : 0)) };
}

/** Width of a "3/10" in the display face, measured in Space Grotesk Bold. */
const dateWidth = (text: string, size: number) =>
  Array.from(text).reduce((w, c) => w + (c === '/' || c === '1' ? 0.44 : 0.62), 0) * size;

/** The largest, most central place for a drawing in a slot that keeps clear of the date in its corner. */
function place(
  draw: (box: number, stroke: number) => Drawing,
  w: number,
  area: number,
  pad: number,
  stroke: number,
  date: { right: number; bottom: number },
): string[] {
  const inner = { x0: pad + stroke / 2, x1: w - pad - stroke / 2, y0: pad + stroke / 2, y1: area - stroke / 2 };
  const top = Math.min(w, area) * 0.92;
  let best = { cost: Infinity, dx: 0, dy: 0, lines: [] as Drawing };
  for (let t = 0; t < 40; t++) {
    const shrink = 0.97 ** t;
    // A little smaller beats far off centre; from here on it can only get worse.
    if ((1 - shrink) * 0.8 >= best.cost) break;
    const lines = draw(top * shrink, stroke);
    const pts = lines.flatMap((l) => dense(l, Math.max(4, stroke * 0.75)));
    const b = boxOf(pts);
    const [lx, hx, ly, hy] = [inner.x0 - b.x0, inner.x1 - b.x1, inner.y0 - b.y0, inner.y1 - b.y1];
    if (lx > hx || ly > hy) continue;
    const mx = w / 2 - (b.x0 + b.x1) / 2;
    const my = (inner.y0 + inner.y1) / 2 - (b.y0 + b.y1) / 2;
    for (let u = 0; u <= 6; u++)
      for (let v = 0; v <= 6; v++) {
        const dx = Math.max(lx, Math.min(hx, mx + ((hx - mx) * u) / 6));
        const dy = Math.max(ly, Math.min(hy, my + ((hy - my) * v) / 6));
        const cost = Math.hypot((dx - mx) * 1.5, dy - my) / w + (1 - shrink) * 0.8;
        if (cost < best.cost && pts.every(([x, y]) => x + dx > date.right || y + dy > date.bottom))
          best = { cost, dx, dy, lines };
      }
  }
  return best.lines.map((l) => pathOf(l, best.dx, best.dy));
}

/** The period's activities of one sport, oldest first. */
export function progressActivities(list: ProgressActivity[], sport: ProgressSport, { from, to }: Period) {
  return list
    .filter((a) => {
      const day = a.startLocal.slice(0, 10);
      return day >= from && day <= to && progressSportOf(a.sportType) === sport;
    })
    .sort((a, b) => (a.startLocal < b.startLocal ? -1 : a.startLocal > b.startLocal ? 1 : a.id - b.id));
}

/** Lays out one slot per activity. Takes 1 to MAX_SLOTS activities, oldest first. */
export function progressLayout(list: ProgressActivity[], sport: ProgressSport): ProgressLayout {
  const g = rowsFor(list.length);
  const months = [...new Set(list.map((a) => a.startLocal.slice(0, 7)))];
  // Type and strokes level off, then grow again for the one or two slots that are as wide as the frame.
  const size = Math.max(23, Math.min(Math.max(46, g.w * 0.092), g.w * 0.16));
  const inset = Math.max(9, g.w * 0.065);
  const stroke = Math.max(4.5, Math.min(Math.max(12, g.w * 0.022), g.w * 0.04));
  const clear = stroke / 2 + Math.max(4, g.w * 0.025);
  const slots: ProgressSlot[] = [];
  g.counts.forEach((count, row) => {
    const w = (FRAME.w - (count - 1) * g.gap) / count;
    for (let col = 0; col < count; col++) {
      const a = list[slots.length];
      const text = `${+a.startLocal.slice(8, 10)}/${+a.startLocal.slice(5, 7)}`;
      const base = inset + size * 0.72;
      slots.push({
        id: a.id,
        x: FRAME.x + col * (w + g.gap),
        y: FRAME.y + row * (g.h + g.gap),
        w,
        h: g.h,
        r: Math.min(30, g.w * 0.12),
        date: { text, x: inset, y: base, size },
        km: a.distance > 0 ? (a.distance / 1000).toFixed(1) : null,
        kmSize: g.label,
        paths: place(drawingOf(a, sport), w, g.h - g.label * 1.5, g.w * 0.055, stroke, {
          right: inset + dateWidth(text, size) + clear,
          bottom: base + clear + size * 0.14,
        }),
        stroke,
        color: months.indexOf(a.startLocal.slice(0, 7)) % 3,
      });
    }
  });
  const devices = garminDevices(list.flatMap((a) => a.device ?? []));
  const text = [devices.join(', '), 'Made with endou', 'Powered by Strava'].filter(Boolean).join(' · ');
  // One line whatever the number of watches: Garmin wants every one of them named.
  return { slots, credit: { text, size: Math.min(22, FRAME.w / (text.length * 0.53)) } };
}
