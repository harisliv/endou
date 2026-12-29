// Made-up Strava activities. In development ?demo serves them in place of the API, so the picker
// and every story can be tried without a Strava account; everywhere, App plays one of them as the
// sample story behind the start screen until the athlete picks an activity. Their weather is made up
// too, so neither asks Open-Meteo.

import type { Activity } from '@endou/core/model';
import type { ProgressActivity, StravaActivity, StravaLap, StravaMe, StravaStreams } from '@endou/core/strava/types';
import type { WeatherHours } from '@endou/core/weather';

type Demo = { summary: StravaActivity; streams: StravaStreams };

const HOUR = 3_600_000;
const DAY = 86_400_000;
const BASE = Date.parse('2026-10-14T07:00:00Z');
const CENTER: [number, number] = [37.9715, 23.7365];

function rand(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** A wobbly closed loop of `meters` that starts and ends at `start`, sampled at the given distances. */
function loop(start: [number, number], meters: number, wobble: number) {
  const shape = (a: number) => 1 + 0.28 * Math.sin(3 * a + wobble) + 0.12 * Math.cos(5 * a + wobble * 2);
  let len = 0;
  const n = 2000;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2;
    const a1 = ((i + 1) / n) * Math.PI * 2;
    len += Math.hypot(
      shape(a1) * Math.cos(a1) - shape(a0) * Math.cos(a0),
      shape(a1) * Math.sin(a1) - shape(a0) * Math.sin(a0),
    );
  }
  const radius = meters / len;
  const mPerLat = 111_320;
  const mPerLon = 111_320 * Math.cos((start[0] * Math.PI) / 180);
  const center: [number, number] = [start[0], start[1] - (radius * shape(0) * 1.3) / mPerLon];
  return (d: number): [number, number] => {
    const a = ((d % meters) / meters) * Math.PI * 2;
    const r = radius * shape(a);
    return [center[0] + (r * Math.sin(a)) / mPerLat, center[1] + (r * Math.cos(a) * 1.3) / mPerLon];
  };
}

type Segment = { seconds: number; speed: number; watts?: number; hr: number; lap?: boolean };

/** Streams and laps for a list of steady segments; each segment with `lap` closes a watch lap. */
function build(
  start: number,
  segments: Segment[],
  opts: { gps?: (d: number) => [number, number]; step: number; seed: number; altitude?: boolean },
): StravaStreams {
  const r = rand(opts.seed);
  const time: number[] = [];
  const distance: number[] = [];
  const velocity: number[] = [];
  const hr: number[] = [];
  const watts: (number | null)[] = [];
  const latlng: [number, number][] = [];
  const altitude: number[] = [];
  const laps: StravaLap[] = [];
  let t = 0;
  let d = 0;
  let lapStart = 0;
  let lapDist = 0;
  let lapHr: number[] = [];
  let lapW: number[] = [];
  for (const seg of segments) {
    for (let s = 0; s < seg.seconds; s += opts.step) {
      const v = seg.speed * (1 + (r() - 0.5) * 0.12);
      const h = Math.round(seg.hr + (r() - 0.5) * 6);
      time.push(t);
      distance.push(d);
      velocity.push(v);
      hr.push(h);
      lapHr.push(h);
      if (seg.watts !== undefined) {
        const w = Math.max(0, Math.round(seg.watts * (1 + (r() - 0.5) * 0.18)));
        watts.push(w);
        lapW.push(w);
      }
      if (opts.gps) latlng.push(opts.gps(d));
      if (opts.altitude) altitude.push(80 + 30 * Math.sin(d / 900) + 12 * Math.sin(d / 230));
      t += opts.step;
      d += v * opts.step;
      lapDist += v * opts.step;
    }
    if (seg.lap) {
      const elapsed = t - lapStart;
      laps.push({
        start: new Date(start + lapStart * 1000).toISOString(),
        elapsed,
        distance: Math.round(lapDist),
        avgSpeed: elapsed > 0 ? lapDist / elapsed : 0,
        avgHr: lapHr.length ? lapHr.reduce((a, b) => a + b, 0) / lapHr.length : null,
        avgWatts: lapW.length ? lapW.reduce((a, b) => a + b, 0) / lapW.length : null,
        avgCadence: seg.watts !== undefined ? 88 : null,
      });
      lapStart = t;
      lapDist = 0;
      lapHr = [];
      lapW = [];
    }
  }
  return {
    time,
    latlng: opts.gps ? latlng : null,
    distance,
    heartrate: hr,
    velocity,
    watts: watts.length ? watts : null,
    altitude: opts.altitude ? altitude : null,
    laps,
  };
}

function summary(
  id: number,
  name: string,
  sportType: string,
  start: number,
  streams: StravaStreams,
  trainer = false,
): StravaActivity {
  const ll = streams.latlng;
  // Gaps well past the usual sample step are pauses, as when a watch auto-pauses.
  const gaps = streams.time.slice(1).map((t, k) => t - streams.time[k]);
  const step = [...gaps].sort((a, b) => a - b)[gaps.length >> 1] ?? 1;
  return {
    id,
    name,
    sportType,
    start: new Date(start).toISOString(),
    elapsed: streams.time[streams.time.length - 1] + 1,
    moving: gaps.reduce((a, g) => (g <= Math.max(5, step * 2) ? a + g : a), 1),
    distance: Math.round(streams.distance?.[streams.distance.length - 1] ?? 0),
    startLatLng: ll ? ll[0] : null,
    endLatLng: ll ? ll[ll.length - 1] : null,
    hasGps: !!ll,
    avgHr: streams.heartrate ? streams.heartrate.reduce((a, b) => a + b, 0) / streams.heartrate.length : null,
    trainer,
    device: 'Garmin Forerunner 965',
  };
}

function kmLaps(total: number, speed: number, hr: number): Segment[] {
  const out: Segment[] = [];
  for (let k = 0; k * 1000 < total; k++) {
    const v = speed * (1 + Math.sin(k * 1.7) * 0.06);
    out.push({ seconds: Math.round(Math.min(1000, total - k * 1000) / v), speed: v, hr: hr + k, lap: true });
  }
  return out;
}

function demos(): Demo[] {
  const list: Demo[] = [];
  const add = (name: string, sport: string, start: number, streams: StravaStreams, trainer = false) =>
    list.push({ summary: summary(list.length + 1, name, sport, start, streams, trainer), streams });

  // Triathlon: swim, ride and run back to back from the same spot.
  const tri = BASE - 2 * DAY;
  const triSwim = build(tri, [{ seconds: 1500, speed: 1.0, hr: 150, lap: true }], {
    gps: loop([37.9405, 23.6935], 1500, 1),
    step: 5,
    seed: 1,
  });
  const triBike = build(
    tri + 1640_000,
    kmLaps(40000, 9.2, 155).map((s) => ({ ...s, watts: 220 })),
    { gps: loop([37.9405, 23.6935], 40000, 2), step: 5, seed: 2, altitude: true },
  );
  const bikeEnd = tri + 1640_000 + (triBike.time[triBike.time.length - 1] + 1) * 1000 + 90_000;
  const triRun = build(bikeEnd, kmLaps(10000, 3.4, 162), {
    gps: loop([37.9405, 23.6935], 10000, 3),
    step: 5,
    seed: 3,
    altitude: true,
  });

  add(
    'Morning Run',
    'Run',
    BASE,
    build(BASE, kmLaps(8400, 3.25, 148), { gps: loop(CENTER, 8400, 0.4), step: 5, seed: 4, altitude: true }),
  );
  const track: Segment[] = [{ seconds: 600, speed: 2.9, hr: 130, lap: true }];
  for (let i = 0; i < 8; i++)
    track.push({ seconds: 75, speed: 5.3, hr: 172, lap: true }, { seconds: 90, speed: 0, hr: 140, lap: true });
  track.push({ seconds: 480, speed: 2.8, hr: 135, lap: true });
  add('Track Tuesday 8×400', 'Run', BASE - DAY, build(BASE - DAY, track, { gps: trackAt, step: 3, seed: 5 }));
  // Standing, walked and jogged recoveries between reps at three paces.
  const ladder: Segment[] = [{ seconds: 926, speed: 3.24, hr: 138, lap: true }];
  for (const rep2000 of [4.31, 4.31, 4.17])
    ladder.push(
      { seconds: 2000 / rep2000, speed: rep2000, hr: 168, lap: true },
      { seconds: 60, speed: 0.8, hr: 150, lap: true },
      { seconds: 228, speed: 4.39, hr: 172, lap: true },
      { seconds: 90, speed: 1.17, hr: 148, lap: true },
      { seconds: 86, speed: 4.65, hr: 176, lap: true },
      { seconds: 120, speed: 2.67, hr: 145, lap: true },
    );
  ladder.push({ seconds: 330, speed: 3.03, hr: 135, lap: true });
  add(
    'Track 3×[2000·1000·400]',
    'Run',
    BASE - 2.5 * DAY,
    build(BASE - 2.5 * DAY, ladder, { gps: trackAt, step: 3, seed: 9 }),
  );
  add(
    'Gravel Loop',
    'Ride',
    BASE - DAY - 3 * 3600_000,
    build(
      BASE - DAY,
      kmLaps(52000, 7.9, 140).map((s) => ({ ...s, watts: 190 })),
      { gps: loop([37.99, 23.78], 52000, 1.3), step: 6, seed: 6, altitude: true },
    ),
  );
  const zwift: Segment[] = [{ seconds: 600, speed: 8, watts: 150, hr: 120, lap: true }];
  for (let i = 0; i < 6; i++)
    zwift.push(
      { seconds: 240, speed: 10, watts: 285, hr: 165, lap: true },
      { seconds: 120, speed: 7, watts: 120, hr: 135, lap: true },
    );
  zwift.push({ seconds: 480, speed: 7.5, watts: 140, hr: 125, lap: true });
  add('Trainer: 6×4 min', 'VirtualRide', BASE - 1.5 * DAY, build(BASE - 1.5 * DAY, zwift, { step: 2, seed: 7 }), true);
  add('Triathlon swim', 'Swim', tri, triSwim);
  add('Triathlon ride', 'Ride', tri + 1640_000, triBike);
  add('Triathlon run', 'Run', bikeEnd, triRun);
  const pool: Segment[] = [{ seconds: 400, speed: 0.95, hr: 120, lap: true }];
  for (let i = 0; i < 10; i++)
    pool.push({ seconds: 92, speed: 1.09, hr: 150, lap: true }, { seconds: 20, speed: 0, hr: 130, lap: true });
  pool.push({ seconds: 200, speed: 0.9, hr: 120, lap: true });
  const treadmill: Segment[] = [{ seconds: 600, speed: 2.8, hr: 128, lap: true }];
  for (let i = 0; i < 5; i++)
    treadmill.push({ seconds: 225, speed: 4.45, hr: 168, lap: true }, { seconds: 90, speed: 2.2, hr: 140, lap: true });
  treadmill.push({ seconds: 420, speed: 2.7, hr: 132, lap: true });
  add('Treadmill 5×1 km', 'Run', BASE - 2.5 * DAY, build(BASE - 2.5 * DAY, treadmill, { step: 2, seed: 10 }), true);
  add('Pool 10×100', 'Swim', BASE - 3 * DAY, build(BASE - 3 * DAY, pool, { step: 2, seed: 8 }));
  add(
    'Open water',
    'Swim',
    BASE - 4 * DAY,
    build(BASE - 4 * DAY, [{ seconds: 2200, speed: 1.05, hr: 145, lap: true }], {
      gps: loop([37.935, 23.695], 2300, 2.2),
      step: 5,
      seed: 9,
    }),
  );
  add(
    'Long Run',
    'Run',
    BASE - 5 * DAY,
    build(BASE - 5 * DAY, kmLaps(21098, 3.42, 141), {
      gps: loop(CENTER, 21098, 1.65),
      step: 2,
      seed: 12,
      altitude: true,
    }),
  );
  return list.sort((a, b) => Date.parse(b.summary.start) - Date.parse(a.summary.start));
}

let cache: Demo[] | null = null;
const all = () => (cache ??= demos());

export const demoMe = async (): Promise<StravaMe> => ({ configured: true, connected: true, name: 'Demo athlete' });
export const demoActivities = async () => ({ activities: all().map((d) => d.summary), hasMore: false });
export async function demoStreams(id: number): Promise<StravaStreams> {
  await new Promise((r) => setTimeout(r, 300));
  const d = all().find((x) => x.summary.id === id);
  if (!d) throw new Error('No such demo activity.');
  return d.streams;
}

/** Google's encoded polyline format, as Strava sends its routes. */
function encodePolyline(points: [number, number][]): string {
  let last = [0, 0];
  let out = '';
  for (const p of points) {
    const now = p.map((v) => Math.round(v * 1e5));
    now.forEach((v, i) => {
      const d = v - last[i];
      let bits = d < 0 ? ~(d << 1) : d << 1;
      for (; bits >= 32; bits >>= 5) out += String.fromCharCode((32 | (bits & 31)) + 63);
      out += String.fromCharCode(bits + 63);
    });
    last = now;
  }
  return out;
}

/** A made-up route of about `km`: a wandering loop, or now and then a way out and back. */
function demoRoute(km: number, r: () => number): string {
  const out = r() < 0.25;
  const waves = [2, 3, 5, 7].map((n) => ({ n, size: ((0.25 + r() * 0.75) * 0.8) / n, at: r() * 6 }));
  const bend = (t: number) => waves.reduce((w, { n, size, at }) => w + size * Math.sin(n * t + at), 0);
  const turn = r() * 6;
  const tall = 0.6 + r() * 0.4;
  const size = (km / (out ? 2.4 : 6.5)) * 0.009;
  const points = Array.from({ length: 121 }, (_, i): [number, number] => {
    const t = (i / 120) * 2 * Math.PI;
    const [x, y] = out
      ? [t / 3 - 1, bend(t / 2) * 0.5]
      : [(1 + bend(t)) * Math.cos(t), (1 + bend(t)) * Math.sin(t) * tall];
    return [
      CENTER[0] + size * (x * Math.sin(turn) + y * Math.cos(turn)),
      CENTER[1] + (size / 0.79) * (x * Math.cos(turn) - y * Math.sin(turn)),
    ];
  });
  return encodePolyline(points);
}

/** Made-up activities for every day asked for, the same each time: a runner's week with rides and swims in it. */
export async function demoProgress(from: string, to: string): Promise<ProgressActivity[]> {
  await new Promise((r) => setTimeout(r, 300));
  const list: ProgressActivity[] = [];
  const add = (a: Omit<ProgressActivity, 'id'>) =>
    list.push({ id: (Date.parse(a.startLocal.slice(0, 10)) / DAY) * 100 + a.sportType.length, ...a });
  for (let t = Date.parse(from); t <= Math.min(Date.parse(to), Date.now()); t += DAY) {
    const r = rand((t / DAY) * 7919);
    r();
    const weekday = new Date(t).getUTCDay();
    const startLocal = `${new Date(t).toISOString().slice(0, 10)}T07:00:00`;
    const watch = 'Garmin Forerunner 965';
    const base = { startLocal, trainer: false, device: watch, route: null };
    if ([0, 2, 4].includes(weekday) || (weekday === 6 && r() < 0.4)) {
      const km = weekday === 0 ? 14 + r() * 10 : 5 + r() * 8;
      if (weekday === 2 && (t / DAY) % 3 === 0)
        add({ ...base, sportType: 'Run', distance: 9600, route: encodePolyline(trackLap()) });
      else if ((t / DAY) % 10 === 0) add({ ...base, sportType: 'Run', distance: 8000, trainer: true });
      else add({ ...base, sportType: 'Run', distance: km * 1000, route: demoRoute(km, r) });
    }
    if ([3, 6].includes(weekday)) {
      const km = 30 + r() * 75;
      if (r() < 0.25) add({ ...base, sportType: 'VirtualRide', distance: 32_000, trainer: true, device: 'Zwift' });
      else add({ ...base, sportType: 'Ride', distance: km * 1000, device: 'Garmin Edge 540', route: demoRoute(km, r) });
    }
    if ([1, 5].includes(weekday)) {
      const open = r() < 0.2;
      const km = 1.5 + r() * 1.5;
      add({ ...base, sportType: 'Swim', distance: km * 1000, route: open ? demoRoute(km, r) : null });
    }
  }
  return list;
}

/** Where `d` metres round a 400 m track is: two straights and two bends of 36.5 m radius, turned a little from north. */
function trackAt(d: number): [number, number] {
  const [straight, r] = [84.4, 36.5];
  const half = straight + Math.PI * r;
  const at = d % (2 * half);
  const side = at < half ? 1 : -1;
  const along = at % half;
  const bend = Math.max(0, along - straight) / r;
  const x = side * (Math.min(along, straight) - straight / 2 + r * Math.sin(bend));
  const y = side * -r * Math.cos(bend);
  return [37.9685 + (y * 0.9 + x * 0.44) / 111_320, 23.7412 + (x * 0.9 - y * 0.44) / 87_760];
}

const trackLap = () => Array.from({ length: 41 }, (_, i) => trackAt(i * 10));

/** A made-up sky for each day, in turn: WMO code, wind (km/h) and where it blows from, and how much cooler or warmer. */
const DEMO_DAYS = [
  { code: 2, wind: 9, from: 20, warmer: 0 },
  { code: 0, wind: 6, from: 200, warmer: 2 },
  { code: 3, wind: 14, from: 330, warmer: -2 },
  { code: 1, wind: 12, from: 45, warmer: 1 },
  { code: 61, wind: 22, from: 225, warmer: -4 },
];

/** Made-up hourly weather around a demo activity: an Athens October day, warmest mid-afternoon. */
export function demoWeather(activity: Activity): WeatherHours {
  const start = Date.parse(activity.startTime);
  const day = DEMO_DAYS[Math.floor(start / DAY) % DEMO_DAYS.length];
  const hours: WeatherHours = { time: [], temp: [], code: [], wind: [], windFrom: [], credit: null };
  const end = start + activity.duration * 1000 + 2 * HOUR;
  for (let t = Math.floor(start / HOUR) * HOUR - 2 * HOUR; t <= end; t += HOUR) {
    const local = (t / HOUR + 3) % 24;
    hours.time.push(t);
    hours.temp.push(19 + day.warmer + 5 * Math.sin(((local - 9) / 24) * 2 * Math.PI));
    hours.code.push(day.code);
    hours.wind.push(day.wind + 2 * Math.sin(t / HOUR));
    hours.windFrom.push(day.from);
  }
  return hours;
}

/** Sky, sun and two ridges of hills for the made-up cover photos. */
const DEMO_SCENES = [
  { sky: ['#1d3f6e', '#f4a261'], sun: '#ffe3b3', hills: ['#5b4b7a', '#232a40'] },
  { sky: ['#4f9fd0', '#dbeef0'], sun: '#fff6d6', hills: ['#4c8a70', '#294536'] },
  { sky: ['#33254f', '#e5637a'], sun: '#ffd0b0', hills: ['#6a3762', '#251a33'] },
];

/** A drawn picture standing in for an activity's Strava cover photo, at about the size Strava sends. */
export function demoCover(id: number): Promise<Blob> {
  const width = 600;
  const height = 800;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const scene = DEMO_SCENES[Math.abs(id) % DEMO_SCENES.length];
  const sky = ctx.createLinearGradient(0, 0, 0, height * 0.75);
  sky.addColorStop(0, scene.sky[0]);
  sky.addColorStop(1, scene.sky[1]);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = scene.sun;
  ctx.beginPath();
  ctx.arc(width * 0.66, height * 0.36, width * 0.11, 0, 2 * Math.PI);
  ctx.fill();
  scene.hills.forEach((color, layer) => {
    const base = height * (0.56 + layer * 0.14);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, height);
    for (let x = 0; x <= width; x += 10)
      ctx.lineTo(x, base + Math.sin(x / (90 + layer * 40) + layer * 2 + id) * 46 + Math.sin(x / 37) * 8);
    ctx.lineTo(width, height);
    ctx.fill();
  });
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not draw the photo.'))), 'image/jpeg', 0.9),
  );
}
