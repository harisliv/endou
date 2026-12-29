import { describe, expect, test } from 'vite-plus/test';
import {
  decodePolyline,
  lastDay,
  MAX_SLOTS,
  missingMonths,
  movePeriod,
  periodAt,
  periodLabel,
  progressActivities,
  progressLayout,
  stepPeriod,
} from '../src/story/progress';
import type { ProgressActivity } from '../src/strava/types';

const activity = (id: number, over: Partial<ProgressActivity> = {}): ProgressActivity => ({
  id,
  sportType: 'Run',
  startLocal: '2026-10-28T07:00:00',
  distance: 8200,
  trainer: false,
  device: 'Garmin Forerunner 965',
  route: null,
  ...over,
});

test('decodes the polyline of the format’s own example', () => {
  expect(decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@')).toEqual([
    [38.5, -120.2],
    [40.7, -120.95],
    [43.252, -126.453],
  ]);
});

describe('periods', () => {
  test('weeks start on Monday, three months end with the month, and both step without gaps', () => {
    expect(periodAt('week', '2027-01-03')).toEqual({ from: '2026-12-28', to: '2027-01-03' });
    expect(periodAt('quarter', '2026-12-29')).toEqual({ from: '2026-10-01', to: '2026-12-31' });
    for (const unit of ['week', 'month', 'quarter'] as const) {
      const p = periodAt(unit, '2027-02-10');
      const back = stepPeriod(unit, p, -1);
      expect(back.to < p.from).toBe(true);
      expect(stepPeriod(unit, back, 1)).toEqual(p);
    }
    expect(periodLabel(periodAt('month', '2026-10-14'))).toBe('October 2026');
    expect(periodLabel(periodAt('quarter', '2027-01-14'))).toBe('November 2026 – January 2027');
    expect(periodLabel(periodAt('week', '2027-01-03'))).toBe('28 Dec – 3 Jan 2027');
  });

  test('picked dates never pass three months, which is at most 92 days', () => {
    expect(lastDay('2026-10-15')).toBe('2027-01-14');
    expect(lastDay('2026-10-01')).toBe('2026-12-31');
    expect(lastDay('2026-11-30')).toBe('2027-02-28');
    expect(movePeriod({ from: '2026-10-01', to: '2026-10-31' }, 'to', '2027-02-28').to).toBe('2027-02-28');
    for (let t = Date.parse('2027-01-01'); t < Date.parse('2029-01-01'); t += 86_400_000) {
      const day = new Date(t).toISOString().slice(0, 10);
      for (const p of [
        { from: day, to: lastDay(day) },
        movePeriod({ from: '2020-01-01', to: '2020-02-01' }, 'to', day),
      ]) {
        const days = (Date.parse(p.to) - Date.parse(p.from)) / 86_400_000 + 1;
        expect(days).toBeGreaterThanOrEqual(89);
        expect(days).toBeLessThanOrEqual(92);
      }
    }
  });

  test('months are asked for three at a time, and only once', () => {
    const october = periodAt('month', '2026-10-14');
    const months = missingMonths(october, new Set())!;
    expect(months).toEqual(['2026-08-01', '2026-09-01', '2026-10-01']);
    expect(missingMonths(periodAt('month', '2026-08-14'), new Set(months))).toBeNull();
    expect(missingMonths({ from: '2026-10-15', to: '2027-01-14' }, new Set(months))).toEqual([
      '2026-11-01',
      '2026-12-01',
      '2027-01-01',
    ]);
  });
});

test('one sport, in the athlete’s own dates, oldest first; walks are not runs', () => {
  const list = [
    activity(1, { startLocal: '2026-10-31T23:59:00' }),
    activity(2, { startLocal: '2026-10-01T00:01:00' }),
    activity(3, { startLocal: '2026-11-01T00:01:00' }),
    activity(4, { sportType: 'Walk' }),
    activity(5, { sportType: 'Ride' }),
  ];
  expect(progressActivities(list, 'run', periodAt('month', '2026-10-14')).map((a) => a.id)).toEqual([2, 1]);
});

describe('layout', () => {
  const square = '_ibE_ibE_af@??_af@~`f@??~`f@';
  /** Points in metres as Strava would encode them, near the equator so both axes scale alike. */
  const metres = (points: number[][]) => {
    let last = [0, 0];
    let out = '';
    for (const p of points) {
      const at = p.map((v) => Math.round((v / 111_320) * 1e5));
      for (const d of [at[1] - last[1], at[0] - last[0]]) {
        let bits = d < 0 ? ~(d << 1) : d << 1;
        for (; bits >= 32; bits >>= 5) out += String.fromCharCode((32 | (bits & 31)) + 63);
        out += String.fromCharCode(bits + 63);
      }
      last = at;
    }
    return out;
  };
  const oval = Array.from({ length: 41 }, (_, i) => {
    const side = i % 40 < 20 ? 1 : -1;
    const bend = ((i % 20) / 19) * Math.PI;
    return [side * (42 + 36.5 * Math.sin(bend)), side * 36.5 * Math.cos(bend)];
  });
  const track = metres(oval);

  test('laps of a track are drawn as a track; hill repeats and a jog to the track keep their route', () => {
    const lines = (route: string, distance: number) =>
      progressLayout([activity(1, { route, distance })], 'run').slots[0].paths.length;
    expect(lines(track, 9600)).toBe(2);
    expect(lines(metres([0, 178, 0, 178, 0].map((y) => [y / 5, y])), 1400)).toBe(1);
    expect(lines(metres([[400, 0], ...oval]), 5000)).toBe(1);
  });

  test('a route over the date line is drawn like anywhere else', () => {
    const bend = [
      [-0.01, 0],
      [0, 0.004],
      [0.01, 0.012],
    ];
    const drawn = (east: number) => {
      const lngs = bend.map(([x]) => ((x + east + 540) % 360) - 180);
      const route = metres(bend.map(([, y], i) => [lngs[i] * 111_320, y * 111_320]));
      return progressLayout([activity(1, { route })], 'run').slots[0].paths;
    };
    expect(drawn(180)).toEqual(drawn(20));
  });

  test('every drawing stays in its slot and off its date, at every count', () => {
    const kinds = [
      activity(0, { route: square }),
      activity(0, { trainer: true }),
      activity(0, { route: track, distance: 9600 }),
    ];
    for (const n of [1, 2, 3, 5, 11, 23, 46, 92, MAX_SLOTS]) {
      const { slots } = progressLayout(
        Array.from({ length: n }, (_, i) => ({ ...kinds[i % 3], id: i })),
        'run',
      );
      expect(slots).toHaveLength(n);
      for (const s of slots) {
        expect(s.paths.length).toBeGreaterThan(0);
        expect(s.x + s.w).toBeLessThanOrEqual(1048.01);
        expect(s.y + s.h).toBeLessThanOrEqual(1844.01);
        for (const [x, y] of s.paths.flatMap((d) =>
          [...d.matchAll(/([-\d.]+) ([-\d.]+)/g)].map((m) => [+m[1], +m[2]]),
        )) {
          expect(x).toBeGreaterThan(0);
          expect(x).toBeLessThan(s.w);
          expect(y).toBeGreaterThan(0);
          expect(y).toBeLessThan(s.h - s.kmSize * 1.5 + 1);
          const dateRight = s.date.x + s.date.size * 2.74;
          expect(x > dateRight || y > s.date.y).toBe(true);
        }
      }
    }
  });

  test('months take turns in colour, and the footer names every Garmin once', () => {
    const { slots, credit } = progressLayout(
      [
        activity(1, { startLocal: '2026-09-30T07:00:00', device: 'Garmin Edge 540' }),
        activity(2),
        activity(3, { device: 'Zwift' }),
        activity(4, { startLocal: '2026-11-02T07:00:00' }),
      ],
      'run',
    );
    expect(slots.map((s) => s.color)).toEqual([0, 1, 1, 2]);
    expect(slots.map((s) => s.date.text)).toEqual(['30/9', '28/10', '28/10', '2/11']);
    expect(credit.text).toBe('Garmin Edge 540, Garmin Forerunner 965 · Made with endou · Powered by Strava');
    expect(progressLayout([activity(1, { device: null })], 'run').credit.text).toBe(
      'Made with endou · Powered by Strava',
    );
  });
});
