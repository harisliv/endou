// A deliberately plain direction that proves the stills pipeline: title, device credit, the route drawing
// itself, the distance counting up, and a closing card with the totals and the static credits.
// Not a design. It will be deleted once the real directions exist.

import { nameCaps } from '@endou/core/story/mapNames';
import { alpha, dim, themeFor } from '@endou/core/story/themes';
import { circlePath, type Node, type Scene } from '../../drawlist';
import { textBox, lineOfRuns } from '../../text';
import { fitRoute, polylinePath, STORY, type RunData } from './_types';

export const meta = {
  slug: 'sample',
  name: 'Sample',
  concept:
    'The plainest possible run story, to prove the harness: the route draws itself, the distance counts up, a closing card.',
};
export const MID_FRAME = 450;
export const FACES = ['space-grotesk-500', 'space-grotesk-700'];

const SIDE = 72;
const LEFT = SIDE;
const RIGHT = STORY.width - SIDE;
/** The route draws from here to there; the closing card covers the frame from CARD on. */
const DRAW_FROM = 30;
const DRAW_TO = 750;
const CARD = 780;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const easeOut = (x: number) => 1 - (1 - clamp01(x)) ** 3;

export function scene(data: RunData): Scene {
  const t = themeFor('run', undefined); // one theme object; every colour below comes from it
  const pts = fitRoute(data.route, { x: LEFT, y: 430, w: RIGHT - LEFT, h: 900 }, 12);
  const route = data.route.points;
  const fullRoute = polylinePath(pts);
  const duration = route[route.length - 1].t;
  const bold = 'space-grotesk-700';
  const medium = 'space-grotesk-500';

  /** Where the runner is at a frame: the point index, how far to the next one, and the distance. */
  function at(frame: number) {
    const time = clamp01((frame - DRAW_FROM) / (DRAW_TO - DRAW_FROM)) * duration;
    let i = 0;
    while (i < route.length - 1 && route[i + 1].t <= time) i++;
    const next = route[Math.min(i + 1, route.length - 1)];
    const frac = next.t > route[i].t ? clamp01((time - route[i].t) / (next.t - route[i].t)) : 0;
    return { i, frac, dist: route[i].dist + (next.dist - route[i].dist) * frac };
  }

  // Static on every frame: the title, and the device credit under it (never animated).
  const header: Node[] = [
    textBox(data.date.label, {
      face: medium,
      size: 28,
      tracking: 0.18,
      fill: dim(t, 0.6),
      left: LEFT,
      right: RIGHT,
      y: 200,
    }),
    textBox(nameCaps(data.title), { face: bold, size: 104, fill: t.ink, left: LEFT, right: RIGHT, y: 300 }),
  ];
  if (data.deviceCredit) {
    header.push(
      textBox(nameCaps(data.deviceCredit), {
        face: medium,
        size: 24,
        tracking: 0.12,
        fill: dim(t, 0.65),
        left: LEFT,
        right: RIGHT,
        y: 350,
      }),
    );
  }

  function journey(frame: number): Node[] {
    const { i, frac, dist } = at(frame);
    const head = [
      pts[i][0] + (pts[Math.min(i + 1, pts.length - 1)][0] - pts[i][0]) * frac,
      pts[i][1] + (pts[Math.min(i + 1, pts.length - 1)][1] - pts[i][1]) * frac,
    ];
    const nodes: Node[] = [
      { type: 'path', d: fullRoute, stroke: dim(t, 0.14), width: 10, cap: 'round', join: 'round' },
      { type: 'path', d: polylinePath(pts, 0, i + 1, frac), stroke: t.accent, width: 12, cap: 'round', join: 'round' },
      { type: 'path', d: circlePath(head[0], head[1], 16), fill: t.ink },
    ];
    const km = (dist / 1000).toFixed(2);
    nodes.push(
      textBox('DISTANCE', {
        face: medium,
        size: 28,
        tracking: 0.2,
        fill: dim(t, 0.6),
        left: LEFT,
        right: RIGHT,
        y: 1440,
      }),
      ...lineOfRuns(
        [
          { text: km, face: bold, size: 180, fill: t.ink },
          { text: 'km', face: medium, size: 64, fill: dim(t, 0.6), gap: 16 },
        ],
        { left: LEFT, right: RIGHT, y: 1620 },
      ).nodes,
    );
    return nodes;
  }

  function card(frame: number): Node[] {
    const cover = easeOut((frame - CARD) / 15);
    const rows: [label: string, value: string, unit: string][] = [
      ['DISTANCE', data.text.distance.value, data.text.distance.unit],
      ['MOVING TIME', data.text.moving, ''],
      ['AVG PACE', data.text.pace.value, data.text.pace.unit],
    ];
    if (data.text.avgHr) rows.push(['AVG HR', String(data.totals.avgHr), 'bpm']);
    const nodes: Node[] = [{ type: 'rect', x: 0, y: 0, w: STORY.width, h: STORY.height, fill: alpha(t.bg, cover) }];
    rows.forEach(([label, value, unit], k) => {
      const appear = easeOut((frame - CARD - 10 - k * 6) / 18);
      const y = 560 + k * 230;
      nodes.push({
        type: 'group',
        y: (1 - appear) * 30,
        opacity: appear,
        children: [
          textBox(label, { face: medium, size: 28, tracking: 0.2, fill: dim(t, 0.6), left: LEFT, right: RIGHT, y }),
          ...lineOfRuns(
            [
              { text: value, face: bold, size: 150, fill: k === 0 ? t.accent : t.ink },
              { text: unit, face: medium, size: 56, fill: dim(t, 0.6), gap: 14 },
            ],
            { left: LEFT, right: RIGHT, y: y + 150 },
          ).nodes,
        ],
      });
    });
    // The closing credit: static, full strength, never animated.
    nodes.push(
      textBox(data.closingCredit, {
        face: medium,
        size: 26,
        fill: dim(t, 0.7),
        left: LEFT,
        right: RIGHT,
        y: STORY.height - 300,
        align: 'center',
      }),
    );
    return nodes;
  }

  return {
    ...STORY,
    faces: FACES,
    sceneAt(frame) {
      const nodes: Node[] = [{ type: 'rect', x: 0, y: 0, w: STORY.width, h: STORY.height, fill: t.bg }];
      if (frame < CARD + 15) nodes.push(...journey(frame));
      if (frame >= CARD) nodes.push(...card(frame));
      nodes.push(...header);
      return nodes;
    },
  };
}
