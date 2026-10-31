import { describe, expect, test } from 'vite-plus/test';
import {
  DEFAULT_EFFECTS,
  LAP_EFFECTS,
  TOTALS_EFFECTS,
  lapEffect,
  lapStarts,
  poseStyle,
  totalsEffect,
  validEffects,
} from '../src/story/effects';
import { FPS } from '../src/story/timeline';

describe('effects', () => {
  test.each(LAP_EFFECTS)('lap effect $id ends with the piece in place, fully drawn', (e) => {
    expect(e.section).toBe('laps');
    expect(e.pose(1)).toMatchObject({ opacity: 1, x: 0, slide: 0, draw: 1, scale: 1, scaleY: 1, rotate: 0 });
    expect(e.pose(1).y).toBeCloseTo(0);
    expect(e.frames).toBeLessThanOrEqual(FPS);
  });

  test.each(TOTALS_EFFECTS)('totals effect $id ends at rest and is in before the closing card', (e) => {
    expect(e.section).toBe('totals');
    expect(poseStyle(e.pose(1))).toEqual({ opacity: 1 });
    // The last card item comes in at delay 50; the shortest card after the totals arrive is 5 s.
    expect(50 + Math.max(e.frames, e.count)).toBeLessThan(5 * FPS);
  });

  test('ids are unique per section', () => {
    expect(new Set(LAP_EFFECTS.map((e) => e.id)).size).toBe(LAP_EFFECTS.length);
    expect(new Set(TOTALS_EFFECTS.map((e) => e.id)).size).toBe(TOTALS_EFFECTS.length);
  });

  test('unknown or missing ids fall back to the defaults', () => {
    expect(validEffects(null)).toEqual(DEFAULT_EFFECTS);
    expect(validEffects({ laps: 'nope', totals: 'stamp' })).toEqual({ laps: 'slide', totals: 'stamp' });
    expect(lapEffect('nope').id).toBe(DEFAULT_EFFECTS.laps);
    expect(totalsEffect(undefined).id).toBe(DEFAULT_EFFECTS.totals);
  });

  test('pieces land a gap apart; hidden ones keep the previous slot', () => {
    const { starts, frames } = lapStarts(30, [true, false, true, true], lapEffect('slide'), 4, 90);
    expect(starts).toEqual([30, 30, 34, 38]);
    expect(frames).toBe(22);
  });

  test('a chained effect lands pieces end to end within its spread', () => {
    const visible = Array.from({ length: 10 }, () => true);
    const { starts, frames } = lapStarts(30, visible, lapEffect('relay'), 4, 90);
    expect(frames).toBe(9);
    expect(starts[1] - starts[0]).toBe(frames);
    expect(starts[9] + frames - 30).toBeLessThanOrEqual(90);
  });
});
