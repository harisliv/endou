import { expect, test } from 'vite-plus/test';
import { legActivity, type Activity } from '../src/model';
import type { StoryMap } from '../src/map/types';
import { buildActivity } from '../src/strava/group';
import { prismBeat, prismModel, projectRibbon } from '../src/story/prism';
import { DEFAULT_3D, isTriathlon } from '../src/story/select';
import { endFrame, pacing, STORY_LENGTHS } from '../src/story/timeline';
import { run, steady, summary } from './fixtures';

function projection(n: number): StoryMap {
  return {
    layers: [],
    focus: [0, 0],
    full: { cx: 0, cy: 0, s: 1 },
    areaName: null,
    xs: Array.from({ length: n }, (_, i) => Math.cos(i / 35) * 130),
    ys: Array.from({ length: n }, (_, i) => Math.sin(i / 35) * 90),
  };
}

function activityWith(...sports: string[]) {
  return buildActivity(
    sports.map((sportType, i) => ({
      summary: summary({ sportType, elapsed: 60, start: `2026-10-14T07:0${2 * i}:00Z` }),
      streams: steady(60, i + 1, [38, 24]),
    })),
  );
}

test('Prism gives all three sports their own turn and counts T1 and T2 in the clock', () => {
  expect(DEFAULT_3D).toBe('prism');
  const race = activityWith('Swim', 'Ride', 'Run');
  expect(isTriathlon(race)).toBe(true);
  expect(isTriathlon(run(15000, 3))).toBe(false);
  const model = prismModel(race, projection(race.points.length), 'laps');
  expect(model.tracks.map((t) => [t.leg.kind, t.before])).toEqual([
    ['swim', 0],
    ['bike', 120],
    ['run', 240],
  ]);
  expect(model.splits).toEqual([]);
  expect([90, 210, 330].map((f) => prismBeat(model, f, 20).index)).toEqual([0, 1, 2]);
  expect(model.tracks[2].before + model.tracks[2].leg.moving).toBe(race.moving);
});

test('only a triathlon uses the TT bike, including when its bike leg is shown alone', () => {
  const athletes = (activity: Activity) =>
    prismModel(activity, projection(activity.points.length), 'distance').tracks.map((track) => track.athlete);
  const tri = activityWith('Swim', 'Ride', 'Run');
  expect(athletes(tri)).toEqual(['swim', 'tt', 'run']);
  expect(athletes(legActivity(tri, 2))).toEqual(['tt']);
  expect(athletes(activityWith('Ride'))).toEqual(['bike']);
  const duathlon = activityWith('Run', 'Ride', 'Run');
  expect(athletes(duathlon)).toEqual(['run', 'bike', 'run']);
  expect(athletes(legActivity(duathlon, 2))).toEqual(['bike']);
});

test('missing GPS cannot be reconnected or recovered from the original points', () => {
  const activity = run(1000, 4);
  const map = projection(activity.points.length);
  map.xs.fill(null, 40, 65);
  map.ys.fill(null, 40, 65);
  const track = prismModel(activity, map, 'distance').tracks[0];
  expect(track.vertices.filter((v) => v.start).map((v) => v.progress)).toEqual([0, 65 / 250]);
  map.xs.fill(null);
  map.ys.fill(null);
  expect(prismModel(activity, map, 'distance').tracks[0].vertices).toEqual([]);
});

test('every length ends on the same angle and complete route, including the 5 second card', () => {
  const activity = run(21100, 4, (i) => 100 + 60 * Math.sin(i / 300));
  const model = prismModel(activity, projection(activity.points.length), 'distance');
  const final = prismBeat(model, endFrame(30), 30);
  for (const length of STORY_LENGTHS) {
    const first = prismBeat(model, 0, length);
    expect(first.progress).toBe(length >= 20 ? 0 : 1);
    expect(prismBeat(model, pacing(length).drawEnd, length).progress).toBe(1);
    expect(prismBeat(model, endFrame(length), length)).toMatchObject({ progress: 1, ending: true, yaw: final.yaw });
    for (const { top, base } of projectRibbon(model.tracks[0], first.yaw)) {
      for (const [x, y] of [top, base]) {
        expect(x >= 70 && x <= 1010 && y > 580 && y < 1290).toBe(true);
      }
    }
  }
});

test('Atlas turns the route and map together without letting tall climbs intrude on the header', () => {
  const activity = run(1000, 4, (i) => i * 2);
  const map = projection(activity.points.length);
  map.atlas = [{ water: [], parks: [], highways: [], roads: [], rivers: [], streets: [[130, 0, 0, 90]] }];
  const track = prismModel(activity, map, 'distance').tracks[0];
  const { cx, cy, focal, pitch } = track.lens;
  const [x, y] = track.vertices[0].point;
  const [north] = projectRibbon(track, Math.PI / 2);
  expect(north.base[0]).toBeCloseTo(cx - y * focal);
  expect(north.base[1]).toBeCloseTo(cy - x * focal * Math.sin(pitch));
  for (const yaw of [-1.32, -0.5, 0, 0.2]) {
    for (const v of projectRibbon(track, yaw)) {
      expect(v.top[1]).toBeGreaterThanOrEqual(598 - 1e-6);
      expect(Math.hypot(v.base[0] - cx, (v.base[1] - cy) / Math.sin(pitch))).toBeLessThan(track.radius * focal);
    }
  }
  map.atlas = [null];
  const offline = prismModel(activity, map, 'distance').tracks[0];
  delete map.atlas;
  expect(projectRibbon(offline, 0)).toEqual(projectRibbon(prismModel(activity, map, 'distance').tracks[0], 0));
});
