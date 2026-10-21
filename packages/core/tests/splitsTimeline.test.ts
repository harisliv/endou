import { expect, test } from 'vite-plus/test';
import { computeSplits } from '../src/splits';
import { buildSplitSegments, splitFrame } from '../src/story/splitsTimeline';
import { pacing } from '../src/story/timeline';
import { run } from './fixtures';

const splits = computeSplits(run(3100, 2.5), 'distance');

test('segments tile the journey, with a floor for the short last split', () => {
  const segs = buildSplitSegments(splits, pacing(30));
  expect(segs[0].f0).toBe(30);
  expect(segs.at(-1)!.f1).toBe(720);
  segs.slice(1).forEach((s, i) => expect(s.f0).toBeCloseTo(segs[i].f1));
  const len = (i: number) => segs[i].f1 - segs[i].f0;
  // 100 m would get a tenth of a full km; the floor is 40 % of the average split.
  expect(len(3) / len(0)).toBeCloseTo((0.4 * 3100) / 4 / 1000);
});

test('splitFrame walks intro, draw, outro, totals', () => {
  const p = pacing(30);
  const segs = buildSplitSegments(splits, p);
  expect(splitFrame(0, segs, splits, p)).toMatchObject({ phase: 'intro', index: 0, t: 0 });
  const mid = (segs[1].f0 + segs[1].f1) / 2;
  expect(splitFrame(mid, segs, splits, p)).toMatchObject({
    phase: 'draw',
    index: 1,
    progress: expect.closeTo(0.5),
    t: expect.closeTo(600),
  });
  expect(splitFrame(730, segs, splits, p)).toMatchObject({ phase: 'outro', index: 3, progress: 1 });
  expect(splitFrame(760, segs, splits, p).phase).toBe('totals');
});

test('a 20 s story lands each split in a few frames', () => {
  const p = pacing(20);
  const segs = buildSplitSegments(splits, p);
  expect(splitFrame(segs[1].f0 + 12, segs, splits, p).progress).toBe(1);
});
