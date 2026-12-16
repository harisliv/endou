// The classic track view (packages/story scenes/Track.tsx): a standard 400 m track seen from the stands, turning
// slowly, with the runner as a dot going round lane 1 counter-clockwise from the finish line and this lap's
// trail behind it. The venue is projected to flat paths (core scenes/perspective.ts); no 3D in the draw list.

import { fitView, pathOf, project, rectPath, type View } from '@endou/core/story/scenes/perspective';
import { mix } from '@endou/core/story/themes';
import { MAX_FRAMES } from '@endou/core/story/timeline';
import {
  ovalPoint,
  TRACK_KERB as KERB,
  TRACK_LANE as LANE,
  TRACK_LANES as LANES,
  TRACK_OUTER as OUTER,
  TRACK_STRAIGHT as STRAIGHT,
  trackRing as ring,
  trackRunnerPoint as runnerPoint,
} from '@endou/core/story/venues';
import { circlePath, type Node } from '../../drawlist';
import { alpha } from '../../shell';
import { ellipsePath } from '../../shapes';
import { glowEllipse, verticalGradient, withAlpha, type SceneBox, type Venue, type VenueInput } from './venue';

const LAP = 400;
const YAW = 0.15;
// The stadium's own colours (the Remotion scene's): tartan, grass and white lines.
const TARTAN: [string, string] = ['#7d3324', '#cf5c3f'];
const GRASS: [string, string] = ['#163d29', '#2a6b43'];
const LINE = '#ffffff';
const SHADOW = '#000000';

/** Mowing stripes across the infield. */
function infieldStripes(view: View): string[] {
  const out: string[] = [];
  const w = 9;
  const half = STRAIGHT / 2 + KERB;
  for (let x = -half, i = 0; x < half; x += w, i++)
    if (i % 2 === 0) out.push(rectPath(view, x, -KERB, Math.min(half, x + w), KERB));
  return out;
}

export function trackStadium({ kit, tl }: VenueInput, box: SceneBox): Venue {
  const t = kit.t;
  const viewAt = fitView(ring(OUTER + 4, 90), box, { pitch: 1.1, dist: 260 }, [-YAW, 0, YAW]);
  const rings = {
    outer: ring(OUTER),
    kerb: ring(KERB),
    apron: ring(OUTER + 4),
    lanes: Array.from({ length: LANES + 1 }, (_, k) => ring(KERB + k * LANE)),
  };
  // The tartan is the ring between the outer edge and the kerb (SVG's even-odd fill): with the draw list's
  // non-zero rule the kerb runs the other way round instead.
  const kerbReversed = [...rings.kerb].reverse();
  const glow = glowEllipse(
    box.x + box.w / 2,
    box.y + box.h / 2,
    box.w * 0.62,
    box.h * 0.62,
    alpha(mix(t.bg, t.ink, 0.14), 0.9),
    alpha(t.bg, 0),
  );

  return ({ frame, state, resting, color }) => {
    const view = viewAt(-YAW + (2 * YAW * frame) / MAX_FRAMES);
    const outer = pathOf(view, rings.outer, true);
    const inner = pathOf(view, rings.kerb, true);
    const apron = pathOf(view, rings.apron, true);
    const tartan = `${outer}${pathOf(view, kerbReversed, true)}`;
    const dist = state.dist;

    // Trail: this lap so far, at most one full lap back.
    const from = Math.max(tl.startDist[state.lap], dist - LAP + 2);
    const trail: [number, number][] = [];
    for (let d = from; d < dist; d += 2) trail.push(runnerPoint(d));
    trail.push(runnerPoint(dist));
    const trailPath = trail.length > 1 ? pathOf(view, trail) : '';
    const [rx, ry] = runnerPoint(dist);
    const [dx, dy] = project(view, rx, ry);
    const [sx, sy] = project(view, rx, ry - 2.2);
    const dotR = Math.max(15, Math.hypot(dx - sx, dy - sy) * 1.3);
    const pulse = resting ? (frame % 30) / 30 : 0;

    const nodes: Node[] = [
      glow,
      { type: 'path', d: apron, fill: mix(t.bg, t.ink, 0.08) },
      { type: 'path', d: tartan, fill: verticalGradient(outer, ...TARTAN) },
      { type: 'path', d: inner, fill: verticalGradient(inner, ...GRASS) },
      {
        type: 'group',
        clip: { d: inner },
        children: infieldStripes(view).map((d): Node => ({ type: 'path', d, fill: alpha(LINE, 0.045) })),
      },
      ...rings.lanes.map((r, k): Node => ({
        type: 'path',
        d: pathOf(view, r, true),
        stroke: alpha(LINE, k === 0 ? 0.95 : 0.6),
        width: k === 0 ? 4 : 2,
      })),
      { type: 'path', d: pathOf(view, [ovalPoint(0, KERB), ovalPoint(0, OUTER)]), stroke: LINE, width: 6 },
    ];
    if (trailPath)
      nodes.push(
        {
          type: 'path',
          d: trailPath,
          stroke: withAlpha(color, 0.35),
          width: dotR * 1.6,
          cap: 'round',
          join: 'round',
        },
        { type: 'path', d: trailPath, stroke: color, width: dotR * 0.7, cap: 'round', join: 'round' },
      );
    nodes.push({
      type: 'path',
      d: ellipsePath(dx, dy + dotR * 0.35, dotR * 1.5, dotR * 0.6),
      fill: alpha(SHADOW, 0.35),
    });
    if (resting)
      nodes.push({
        type: 'path',
        d: circlePath(dx, dy, dotR + pulse * dotR * 3),
        stroke: withAlpha(color, 1 - pulse),
        width: 4,
      });
    nodes.push(
      { type: 'path', d: circlePath(dx, dy, dotR * 2.4), fill: withAlpha(color, 0.18) },
      { type: 'path', d: circlePath(dx, dy, dotR), fill: color, stroke: LINE, width: 4 },
    );
    return nodes;
  };
}
