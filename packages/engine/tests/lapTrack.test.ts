// The layout test from plan §1: lay the story out for every length and for awkward data, on every frame,
// and fail when any text leaves the box its layout promised. Runs in Node with no browser, because the
// engine measures text from the font files' own numbers.

import { beforeAll, describe, expect, test } from 'vite-plus/test';
import { DEFAULT_MAX_HR } from '@endou/core/hrZones';
import type { Activity } from '@endou/core/model';
import { themeFor } from '@endou/core/story/themes';
import { STORY_LENGTHS, type StoryLength } from '@endou/core/story/timeline';
import { buildActivity } from '@endou/core/strava/group';
import { demoActivities, demoStreams } from '@endou/story/strava/demo';
import { textNodes, type Node } from '../src/drawlist';
import { LAP_TRACK_FACES, lapTrackScene } from '../src/stories/lapTrack';
import { loadMetrics, textExtent } from '../src/text';

async function demo(name: string): Promise<Activity> {
  const { activities } = await demoActivities();
  const summary = activities.find((a) => a.name === name)!;
  return buildActivity([{ summary, streams: await demoStreams(summary.id) }]);
}

const scene = (activity: Activity, length: StoryLength) =>
  lapTrackScene({ activity, theme: themeFor('track', undefined), maxHr: DEFAULT_MAX_HR, showHr: true, length });

/** Every number in the draw list, so a NaN from a bad division never reaches a canvas. */
function numbers(nodes: Node[], out: number[] = []): number[] {
  const walk = (v: unknown) => {
    if (typeof v === 'number') out.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(nodes);
  return out;
}

function overflows(s: ReturnType<typeof scene>) {
  const bad: string[] = [];
  for (let f = 0; f < s.frames; f++) {
    const nodes = s.sceneAt(f);
    if (numbers(nodes).some((n) => !Number.isFinite(n))) bad.push(`frame ${f}: a number is not finite`);
    for (const n of textNodes(nodes)) {
      if (!n.box) continue;
      const [x0, x1] = textExtent(n);
      if (x0 < n.box[0] - 0.5 || x1 > n.box[1] + 0.5)
        bad.push(`frame ${f}: "${n.text}" ${x0.toFixed(1)}–${x1.toFixed(1)} leaves ${n.box[0]}–${n.box[1]}`);
    }
  }
  return bad;
}

beforeAll(() => loadMetrics(LAP_TRACK_FACES));

describe('lap story on the track', () => {
  test.each(STORY_LENGTHS)('no text leaves its box at %i s', async (length) => {
    expect(overflows(scene(await demo('Track Tuesday 8×400'), length))).toEqual([]);
  });

  test('a very long device name shrinks, then ends in an ellipsis, and stays in its box', async () => {
    const activity = await demo('Track Tuesday 8×400');
    const long: Activity = {
      ...activity,
      source: {
        ...activity.source,
        devices: [`Garmin Forerunner 965 ${'Solar Sapphire Titanium Anniversary Edition '.repeat(4)}`],
      },
    };
    const s = scene(long, 30);
    expect(overflows(s)).toEqual([]);
    const credits = textNodes(s.sceneAt(200)).filter((n) => n.text.startsWith('GARMIN'));
    expect(credits.length).toBe(1);
    expect(credits[0]!.text.endsWith('…')).toBe(true);
    expect(credits[0]!.size).toBeLessThan(24);
  });

  test('the Strava credit is on the closing card of every length', async () => {
    const activity = await demo('Track Tuesday 8×400');
    for (const length of STORY_LENGTHS) {
      const s = scene(activity, length);
      const words = textNodes(s.sceneAt(s.frames - 1))
        .map((n) => n.text)
        .join(' ');
      expect(words).toContain('Powered by Strava');
    }
  });

  test('the same frame is the same draw list every time', async () => {
    const s = scene(await demo('Track Tuesday 8×400'), 30);
    expect(JSON.stringify(s.sceneAt(431))).toBe(JSON.stringify(s.sceneAt(431)));
  });
});
