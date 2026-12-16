// The story shell on its own: backdrops for every pattern, the totals effects' poses as CSS would place them,
// weight matching, titles in their fixed box, and the credits a story cannot leave out.

import { beforeAll, describe, expect, test } from 'vite-plus/test';
import type { Activity } from '@endou/core/model';
import { DEFAULT_EFFECTS, TOTALS_EFFECTS } from '@endou/core/story/effects';
import { THEMES, themeFor, type Theme } from '@endou/core/story/themes';
import { buildActivity } from '@endou/core/strava/group';
import { demoActivities, demoStreams } from '@endou/story/strava/demo';
import { textNodes, type Group, type Node } from '../src/drawlist';
import {
  backdrop,
  cardEntrances,
  checkStory,
  creditRow,
  entrance,
  kitFaces,
  matchWeight,
  nonFinite,
  storyKit,
  storyScene,
  titleBlock,
} from '../src/shell';
import { loadMetrics, textExtent } from '../src/text';

const ALL = Object.values(THEMES).flat();
const PATTERNS = [...new Map(ALL.map((t) => [t.pattern, t])).values()];

let run: Activity;
beforeAll(async () => {
  await loadMetrics([...new Set(ALL.flatMap((t) => kitFaces(t)))]);
  const { activities } = await demoActivities();
  const summary = activities.find((a) => a.name === 'Track Tuesday 8×400')!;
  run = buildActivity([{ summary, streams: await demoStreams(summary.id) }]);
});

describe('backdrop', () => {
  test.each(PATTERNS.map((t) => [t.pattern, t] as [string, Theme]))(
    'the %s pattern is finite, deterministic and starts with the background colour',
    (_p, t) => {
      for (const frame of [0, 1, 450, 899]) {
        const a = backdrop(t, frame, { opacity: 0.7 });
        expect(nonFinite(a)).toBe(0);
        expect(JSON.stringify(a)).toBe(JSON.stringify(backdrop(t, frame, { opacity: 0.7 })));
        expect(a[0]).toEqual({ type: 'rect', x: 0, y: 0, w: 1080, h: 1920, fill: t.bg });
      }
    },
  );

  test('opacity 0 leaves the colours and drops the glow and the pattern', () => {
    const t = ALL.find((x) => x.glow && x.pattern !== 'plain' && x.bg2 !== x.bg)!;
    expect(backdrop(t, 10, { opacity: 0 })).toHaveLength(2);
  });
});

describe('weights', () => {
  test('CSS font matching', () => {
    expect(matchWeight([400, 600], 700)).toBe(600);
    expect(matchWeight([500, 700], 400)).toBe(500);
    expect(matchWeight([400, 700], 500)).toBe(400);
    expect(matchWeight([600, 800], 300)).toBe(600);
    expect(matchWeight([400], 900)).toBe(400);
  });

  test('every theme names faces that are bundled', () => {
    for (const t of ALL) {
      const kit = storyKit({ theme: t });
      expect(kit.faces).toEqual(kitFaces(t));
      expect(() => kit.body(700)).not.toThrow();
    }
  });
});

describe('totals effects', () => {
  const kit = () => storyKit({ theme: themeFor('run', undefined) });

  test.each(TOTALS_EFFECTS.map((e) => e.id))('%s lands every item at rest and finite on the way', (id) => {
    const effect = storyKit({ theme: themeFor('run', undefined), effects: { ...DEFAULT_EFFECTS, totals: id } }).effects
      .totals;
    for (const beat of ['totals', 'card'] as const) {
      for (let f = 0; f <= 90; f++) {
        const e = cardEntrances(f, beat, effect);
        const g = entrance(e.appear(6), [{ type: 'rect', x: 72, y: 300, w: 100, h: 40, fill: '#000' }], {
          left: 72,
          top: 300,
          height: 40,
        });
        expect(nonFinite([g])).toBe(0);
      }
      const done = cardEntrances(90, beat, effect);
      // JSON: -0 from (1 - 1) * -90 is at rest too.
      expect(JSON.parse(JSON.stringify(done.appear(6)))).toEqual({
        opacity: 1,
        x: 0,
        y: 0,
        scale: 1,
        scaleY: 1,
        rotate: 0,
      });
      expect(done.countUp(6)).toBe(1);
      expect(done.cover).toBe(1);
    }
    expect(kit().effects.totals.id).toBe('rise');
  });

  test('a scaled pose turns around the left edge at the middle, as CSS transform-origin: left center', () => {
    const pose = { opacity: 0.5, x: 0, y: 0, scale: 2, scaleY: 1, rotate: 0 };
    const g = entrance(pose, [], { left: 100, top: 200, height: 40 }) as Group;
    // translate(100, 220) scale(2) translate(-100, -220): the point (100, 220) stays put.
    expect([g.x, g.y, g.scale]).toEqual([100, 220, 2]);
    expect([(g.children[0] as Group).x, (g.children[0] as Group).y]).toEqual([-100, -220]);
    const unfold = entrance({ ...pose, scale: 1, scaleY: 0.5 }, [], { left: 100, top: 200, height: 40 }) as Group;
    expect([unfold.y, unfold.scaleY]).toEqual([200, 0.5]);
  });
});

describe('text and credits', () => {
  test('a long title takes two lines in its box, then shrinks, then ends in an ellipsis', () => {
    const kit = storyKit({ theme: themeFor('run', undefined) });
    const o = { left: 72, right: 600, top: 262, height: 260, faceId: kit.display('heavy'), size: 112, lineHeight: 120 };
    const one = titleBlock(kit, 'TRACK', o);
    expect(one).toHaveLength(1);
    const two = titleBlock(kit, 'SATURDAY LONG RUN', o);
    expect(two.length).toBeLessThanOrEqual(2);
    const long = titleBlock(kit, 'THE LONGEST SATURDAY MORNING RUN ALONG THE WHOLE RIVER AND BACK AGAIN', o);
    expect(long).toHaveLength(2);
    expect(long[1].text.endsWith('…')).toBe(true);
    for (const n of [...one, ...two, ...long]) {
      const [x0, x1] = textExtent(n);
      expect(x0).toBeGreaterThanOrEqual(o.left - 0.5);
      expect(x1).toBeLessThanOrEqual(o.right + 0.5);
      expect(n.y).toBeLessThanOrEqual(o.top + o.height);
    }
  });

  test('the weather wraps under a long credit rather than crowd it', () => {
    const weather = { sky: 'rain' as const, night: false, temp: 18, wind: 22, windFrom: 300, credit: null };
    const kit = storyKit({ theme: themeFor('run', undefined), weather });
    expect(creditRow(kit, run).height).toBe(36);
    const long = { ...run, source: { ...run.source, devices: ['Garmin Forerunner 965 Solar Sapphire Edition'] } };
    expect(creditRow(kit, long).height).toBe(76);
  });

  test('storyScene adds the credits last and checkStory catches a story that hides them', () => {
    const kit = storyKit({ theme: themeFor('run', undefined) });
    const s = storyScene(kit, run, {
      frames: 3,
      frame: (f) => ({
        nodes: [{ type: 'rect', x: 0, y: 0, w: 1080, h: 1920, fill: '#fff' }],
        credit: { top: 392 },
        closing: f === 2,
      }),
    });
    const last = s.sceneAt(2);
    expect(textNodes(last.slice(-1))[0].text).toContain('Powered by Strava');
    expect(checkStory(s, run).problems).toEqual([]);

    const covered = {
      ...s,
      sceneAt: (f: number): Node[] => [...s.sceneAt(f), { type: 'rect', x: 0, y: 0, w: 1080, h: 1920, fill: '#000' }],
    };
    const r = checkStory(covered, run);
    expect(r.problems.join(' ')).toMatch(/source credits/);
    expect(r.problems.join(' ')).toMatch(/device credit/);
  });
});
