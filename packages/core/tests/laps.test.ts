import { describe, expect, test } from 'vite-plus/test';
import {
  classifyLaps,
  groupFor,
  lapGroups,
  normalizeGroups,
  suggestGroups,
  suggestRoles,
  withWorkout,
  type RawLap,
} from '../src/laps';
import type { LapRole } from '../src/model';
import { run } from './fixtures';

const lap = (distance: number, avgSpeed: number, avgWatts: number | null = null): RawLap => ({
  start: 0,
  end: 60,
  distance,
  avgSpeed,
  avgHr: null,
  avgWatts,
  avgCadence: null,
});

/** Back-to-back laps from [metres, seconds] pairs. */
function session(steps: [number, number][]): RawLap[] {
  let t = 0;
  return steps.map(([distance, seconds]) => {
    const l = { ...lap(distance, distance / seconds), start: t, end: t + seconds };
    t += seconds;
    return l;
  });
}

/** Seconds for `meters` at a pace given as min:ss per km. */
const at = (meters: number, pace: string): [number, number] => {
  const [m, s] = pace.split(':').map(Number);
  return [meters, ((m * 60 + s) * meters) / 1000];
};

describe('suggestRoles', () => {
  test('a track session: 3 km warm-up, 3 × [2000 · 1000 · 400] with standing and jogged recoveries', () => {
    const set = (p2000: string): [number, number][] => [
      at(2000, p2000),
      [50, 60], // 1' standing, a few steps
      at(1000, '3:48'),
      [105, 90], // 90" walking
      at(400, '3:35'),
      [320, 120], // 2' jog, 6:15/km
    ];
    const laps = session([at(3000, '5:09'), ...set('3:52'), ...set('3:52'), ...set('4:00'), at(1000, '5:30')]);
    const sets = ['main', 'rest', 'main', 'rest', 'main', 'rest'];
    expect(suggestRoles(laps)).toEqual([
      'warmup',
      ...sets,
      ...sets,
      // After the last rep, the jog and the cool-down can't be told apart.
      ...sets.slice(0, 5),
      'cooldown',
      'cooldown',
    ]);
  });

  test('back-to-back pace changes stay main', () => {
    const laps = session([at(3000, '5:10'), at(2000, '4:10'), at(1000, '3:50'), at(400, '3:35'), [0, 120]]);
    expect(suggestRoles(laps)).toEqual(['warmup', 'main', 'main', 'main', 'cooldown']);
  });

  test('a progression run is all main', () => {
    const laps = session(['5:00', '4:50', '4:40', '4:30', '4:20', '4:10', '4:00', '3:50'].map((p) => at(1200, p)));
    expect(suggestRoles(laps).every((r) => r === 'main')).toBe(true);
  });

  test('a hilly run on km auto-laps is all main', () => {
    const laps = session([at(1000, '5:00'), at(1000, '6:40'), at(1000, '4:40'), at(1000, '6:20'), at(430, '5:10')]);
    expect(suggestRoles(laps).every((r) => r === 'main')).toBe(true);
  });

  test('a 1′ on / 1′ off fartlek splits on pace even though every lap is a minute', () => {
    const laps = session([
      [272, 60],
      [207, 60],
      [272, 60],
      [207, 60],
      [272, 60],
      [207, 60],
    ]);
    expect(suggestRoles(laps)).toEqual(['main', 'rest', 'main', 'rest', 'main', 'cooldown']);
  });

  test('strides shorter than 30 s do not push the reps down to rest', () => {
    const laps = session([
      at(3000, '5:10'),
      [100, 18],
      [60, 60],
      [100, 18],
      at(1000, '3:40'),
      [250, 90],
      at(1000, '3:40'),
    ]);
    expect(suggestRoles(laps)).toEqual(['warmup', 'main', 'rest', 'main', 'main', 'rest', 'main']);
  });

  test('standing still between reps is rest', () => {
    const laps = [lap(1000, 3), lap(400, 5.5), lap(200, 2.8), lap(400, 5.6), lap(0, 0), lap(400, 5.4), lap(1000, 3.1)];
    expect(suggestRoles(laps)).toEqual(['warmup', 'main', 'rest', 'main', 'rest', 'main', 'cooldown']);
  });

  test('a trainer ride with no distance is never rest', () => {
    expect(suggestRoles([lap(0, 0), lap(0, 0)])).toEqual(['main', 'main']);
  });

  test('power decides when every moving lap has it', () => {
    // Same speed everywhere (no speed sensor), but power separates the efforts.
    const laps = [lap(0, 0, 150), lap(0, 0, 300), lap(0, 0, 140), lap(0, 0, 310)];
    expect(suggestRoles(laps)).toEqual(['warmup', 'main', 'rest', 'main']);
  });
});

test('classifyLaps keeps the lap fields', () => {
  const [out] = classifyLaps([{ ...lap(400, 5), avgHr: 170, avgCadence: 90 }]);
  expect(out).toMatchObject({ distance: 400, avgSpeed: 5, avgHr: 170, avgCadence: 90, role: 'main' });
});

describe('withWorkout', () => {
  const a = run(2000, 4);
  a.laps = classifyLaps([lap(1000, 3), lap(400, 5.5), lap(600, 3)]);

  test("puts the athlete's roles on the laps", () => {
    const roles: LapRole[] = ['warmup', 'main', 'main'];
    expect(withWorkout(a, { roles, groups: null }).laps.map((l) => l.role)).toEqual(roles);
  });

  test('ignores roles saved for a different number of laps', () => {
    expect(withWorkout(a, { roles: ['main', 'main'], groups: null })).toBe(a);
  });

  test("keeps the athlete's groups when they fit the roles", () => {
    const roles: LapRole[] = ['main', 'main', 'main'];
    expect(withWorkout(a, { roles, groups: [0, 1, 0] }).laps.map((l) => l.group)).toEqual([0, 1, 0]);
  });

  test('suggests groups again when the saved ones no longer fit', () => {
    const roles: LapRole[] = ['warmup', 'main', 'rest'];
    expect(withWorkout(a, { roles, groups: [0, 0, 0] }).laps.map((l) => l.group)).toEqual([null, 0, null]);
  });
});

describe('groups', () => {
  const roled = (steps: [number, number][], roles: LapRole[]) =>
    session(steps).map((l, i) => ({ ...l, role: roles[i] }));

  test('reps within 10% of each other share a letter, in order of the first rep', () => {
    const laps = roled(
      [
        [2000, 600],
        [400, 85],
        [395, 120],
        [1010, 230],
        [100, 60],
        [410, 84],
        [990, 228],
        [1500, 540],
      ],
      ['warmup', 'main', 'rest', 'main', 'rest', 'main', 'main', 'cooldown'],
    );
    expect(suggestGroups(laps)).toEqual([null, 0, null, 1, null, 0, 1, null]);
  });

  test('a trainer without distance groups by time', () => {
    const laps = roled(
      [
        [0, 180],
        [0, 60],
        [0, 185],
        [0, 60],
        [0, 600],
      ],
      ['main', 'rest', 'main', 'rest', 'main'],
    );
    expect(suggestGroups(laps)).toEqual([0, null, 0, null, 1]);
  });

  test('a lap that becomes main joins the similar group, or starts a new one', () => {
    const laps = roled(
      [
        [400, 85],
        [400, 84],
        [1000, 230],
      ],
      ['main', 'main', 'main'],
    );
    expect(groupFor(laps, [0, null, null], 1)).toBe(0);
    expect(groupFor(laps, [0, 0, null], 2)).toBe(1);
  });

  test('letters close up in order of the first rep', () => {
    expect(normalizeGroups([3, null, 1, 3, 1])).toEqual([0, null, 1, 0, 1]);
  });

  test('averages each group over its reps', () => {
    const a = run(2000, 4);
    a.laps = classifyLaps(
      session([
        [400, 80],
        [100, 90],
        [400, 90],
        [100, 90],
      ]),
    ).map((l, i) => ({
      ...l,
      avgHr: [170, 120, 180, 120][i],
    }));
    const [g] = lapGroups(a);
    expect(g).toMatchObject({ group: 0, laps: [0, 2], distance: 400, seconds: 85 });
    expect(g.speed).toBeCloseTo(800 / 170);
    expect(g.avgHr).toBe(Math.round((170 * 80 + 180 * 90) / 170));
  });
});
