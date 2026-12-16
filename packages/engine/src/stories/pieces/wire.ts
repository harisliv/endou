// The wireframe (PiecesStory.tsx Wire): no map image. The route stands up in 3D by its own altitude over a
// ground grid, drawing split by split in the theme's palette with thin drop lines under it, while it slowly
// turns like an object on a turntable. As each split is done, a flag rises from it: a post above the route
// with the km badge and pace on top. The map is sketched flat on the ground from the vector tiles, with a few
// names. The camera keeps its distance and never follows the route, so it is never a flyover.
//
// Every bit of geometry is @endou/core/story/wire (plain TypeScript, shared with the native app); this file
// only turns it into draw-list nodes. Everything that does not change per frame is worked out once.

import { movingAt, type Activity } from '@endou/core/model';
import type { StoryMap } from '@endou/core/map/types';
import { computeSplits, type Split, type SplitBy } from '@endou/core/splits';
import { formatPace, type Pace } from '@endou/core/story/format';
import { nameCaps, type MapNames } from '@endou/core/story/mapNames';
import { alpha, mapColors } from '@endou/core/story/themes';
import { endFrame, FPS, HEIGHT, pacing, WIDTH, type StoryLength } from '@endou/core/story/timeline';
import {
  wireCardFit,
  wireCover,
  wireCurtain,
  wireDepth,
  wireFlagBox,
  wireFlagRoom,
  wireFlags,
  wireFlagScale,
  wireFlagSpots,
  wireGrid,
  wireLabels,
  WIRE_LABEL_SIZE,
  wireLift,
  wireModel,
  wirePointAt,
  wireRoute,
  wireRouteRect,
  wireScreen,
  wireSketch,
  wireSketchPaths,
  wireView,
  wireYaw,
  type Vec3,
  type WireFit,
  type WireFlag,
  type WireModel,
  type WireTag,
} from '@endou/core/story/wire';
import { circlePath, type Node } from '../../drawlist';
import { backdrop, routeStroke, storyScene, withAlpha, type Kit, type StoryFrame } from '../../shell';
import {
  ART_CENTER,
  badgeText,
  easeOutCubic,
  faded,
  FLAG_TEXT_GAP,
  LEADER_FRAMES,
  LIVE_TOP,
  liveStats,
  mapCorner,
  outroAt,
  paceTag,
  ramp,
  routeDraw,
  routeHeader,
  routeTotals,
  splitColors,
  svgRuns,
  totalsStartOf,
  WIRE_STEP_FADE,
} from './parts';
import { CHART_TOP, chartColors, splitsChart, WHOLE_DRAW_FRAMES } from './whole';

/**
 * Where the wireframe route and the lowest flag tops fit, all the way round the turntable; the grid and map
 * around it may run past. Its top leaves room for the tags above the posts.
 */
const WIRE_BOX = { x: 90, y: 560, w: 900, h: 820 };
/** Drawn whole, the route fits above its splits chart. */
const WIRE_WHOLE_BOX = { x: 90, y: 480, w: 900, h: 640 };
/** Where the route sits on the closing card: the room between the header and the totals. */
const WIRE_CARD_BOX = { x: 90, y: 480, w: 900, h: 500 };

/**
 * Every part of the artwork the screen shows, from the first frame to the closing card (the frames between
 * show no more than the two ends): the map reaches this far, so it always fills the screen.
 */
function wireFrame(fit: WireFit) {
  const x0 = Math.min(0, -fit.x / fit.scale);
  const y0 = Math.min(0, -fit.y / fit.scale);
  const x1 = Math.max(WIDTH, (WIDTH - fit.x) / fit.scale);
  const y1 = Math.max(HEIGHT, (HEIGHT - fit.y) / fit.scale);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** The wireframe's camera and the closing card's fit, keeping room above the route for the flags (none when whole). */
function wireCamera(model: WireModel, draw: RouteDraw) {
  const lift = draw === 'whole' ? 0 : wireFlagRoom(model);
  const viewAt = wireView(model, draw === 'whole' ? WIRE_WHOLE_BOX : WIRE_BOX, lift);
  return { viewAt, fit: wireCardFit(model, viewAt, WIRE_CARD_BOX, lift) };
}

/**
 * The route-space area the wireframe's map must cover to fill the screen, given the route's projected points:
 * what the map builder fetches tiles for (PiecesStory wireMapCover, buildMap's `sketch.cover`).
 */
export function wireMapCover(
  activity: Activity,
  xs: (number | null)[],
  ys: (number | null)[],
  draw: RouteDraw = 'splits',
) {
  const model = wireModel(activity.points, xs, ys);
  const { viewAt, fit } = wireCamera(model, draw);
  return wireRouteRect(model, wireCover(viewAt, wireFrame(fit)));
}

/** The map around the grid draws at these shares of the strength it has on the grid: the near ring, then the edge. */
const FAR_SKETCH = 0.6;
const EDGE_SKETCH = 0.38;
/** Frames the wireframe takes to draw in a full story. */
const WIRE_DRAW_FRAMES = Math.round(5 * FPS);
/** Frames a point of the route takes to rise from the ground to its elevation once the line reaches it. */
const WIRE_RISE_FRAMES = 30;
const wireRise = (since: number) => easeOutCubic(ramp(since, 0, WIRE_RISE_FRAMES));
/** Route-space pixels between the curtain's drop lines. */
const CURTAIN_EVERY = 14;
const WIRE_ROUTE_WIDTH = 4;
/** Names on the map draw at these strengths in the grid, the near ring and the edge ring. */
const NAME_STRENGTH = { near: 1, far: 0.75, edge: 0.5 } as const;
/** Names fade out over this many pixels as they turn toward the header, the live stats or the sides. */
const NAME_FADE = 70;
const NAME_TOP = 470;
const NAME_BOTTOM = LIVE_TOP - 40;
const NAME_SIDE = 150;
/** Where names may sit as the story plays, above `bottom`, so they are picked from what is on screen. */
const nameRoom = (bottom: number) => ({
  x: NAME_SIDE + 60,
  y: NAME_TOP + 20,
  w: WIDTH - 2 * NAME_SIDE - 120,
  h: bottom - NAME_TOP - 40,
});
/** Where names may sit on the closing card's screen, between the header and the totals. */
const NAME_CARD = { x: NAME_SIDE, y: 470, w: WIDTH - 2 * NAME_SIDE, h: 500 };
/** Flags' tags stay under the header and over the live stats as the story plays, */
const FLAG_FRAME = { x: 24, y: NAME_TOP, w: WIDTH - 48, h: LIVE_TOP - 40 - NAME_TOP };
/** and under the header and over the totals on the closing card. */
const FLAG_CARD = { x: 24, y: 452, w: WIDTH - 48, h: 548 };
/** A tag's badge diameter, which is also its pace's size: smaller when there are many. */
const flagSize = (n: number) => (n <= 10 ? 44 : n <= 20 ? 36 : 30);
/** Display-face digits run about this share of their size wide (`fs` evens faces out), enough to keep tags apart. */
const DIGIT_WIDTH = 0.56;
const tagText = (pace: Pace, size: number) =>
  FLAG_TEXT_GAP + DIGIT_WIDTH * size * (pace.value.length + 0.12 + pace.unit.length * 0.5);

/**
 * The order flags are placed in, most wanted first: every fifth split and the last, then the rest spread
 * evenly, so when they don't all fit, the ones left out are scattered rather than all at the end. Rests get none.
 */
function flagOrder(splits: Split[]): number[] {
  const ks = splits.flatMap((s, k) => (s.rest ? [] : [k]));
  const spread: number[] = [];
  const add = (j: number) => {
    if (!spread.includes(ks[j])) spread.push(ks[j]);
  };
  if (ks.length) [0, ks.length - 1].forEach(add);
  for (let parts = 2; spread.length < ks.length; parts *= 2)
    for (let j = 1; j < parts; j += 2) add(Math.round((j * (ks.length - 1)) / parts));
  const first = (k: number) => (k + 1) % 5 === 0 || k === ks[ks.length - 1];
  return [...spread.filter(first), ...spread.filter((k) => !first(k))];
}

type Flag = WireFlag & { tag: WireTag };

/** Each split's flag, or null where it has none: placed once, over the whole turntable and the closing card. */
function placeFlags(
  model: WireModel,
  splits: Split[],
  kind: Activity['legs'][number]['kind'],
  { viewAt, fit }: ReturnType<typeof wireCamera>,
): (Flag | null)[] {
  const order = flagOrder(splits).flatMap((k) => {
    const at = wireFlagSpots(model, splits[k].firstPoint, splits[k].lastPoint);
    return at.length ? [{ k, at }] : [];
  });
  const size = flagSize(order.length);
  const tags = order.map(({ k, at }) => ({ at, size, text: tagText(formatPace(kind, splits[k].speed), size) }));
  const placed = wireFlags(model, viewAt, tags, FLAG_FRAME, { fit, box: FLAG_CARD });
  const flags: (Flag | null)[] = splits.map(() => null);
  order.forEach(({ k }, i) => {
    const f = placed[i];
    if (f) flags[k] = { ...f, tag: tags[i] };
  });
  return flags;
}

/** Names sit where they are clear as the story plays (`nameRoom`) and on the closing card, in the artwork's pixels. */
function nameBox(fit: WireFit, bottom: number) {
  const room = nameRoom(bottom);
  const x0 = Math.max(room.x, (NAME_CARD.x - fit.x) / fit.scale);
  const y0 = Math.max(room.y, (NAME_CARD.y - fit.y) / fit.scale);
  const x1 = Math.min(room.x + room.w, (NAME_CARD.x + NAME_CARD.w - fit.x) / fit.scale);
  const y1 = Math.min(room.y + room.h, (NAME_CARD.y + NAME_CARD.h - fit.y) / fit.scale);
  return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
}

export type WireProps = {
  activity: Activity;
  map: StoryMap;
  splitBy: SplitBy;
  showHr: boolean;
  length: StoryLength;
  /** Split by split in the palette, or drawn whole in the accent with the splits charted under it. */
  draw?: RouteDraw;
  mapNames?: MapNames;
};

export type RouteDraw = 'splits' | 'whole';

const round = { cap: 'round', join: 'round' } as const;

export function wireframe(
  kit: Kit,
  { activity, map, splitBy, showHr, length, draw: routeAs = 'splits', mapNames }: WireProps,
) {
  const t = kit.t;
  const p = pacing(length);
  const whole = routeAs === 'whole';
  const totalsStart = totalsStartOf(length);
  const splits = computeSplits(activity, splitBy);
  const colors = splitColors(kit, splits, whole ? t.accent : undefined);
  const nameBottom = whole ? CHART_TOP - 40 : NAME_BOTTOM;
  const model = wireModel(activity.points, map.xs, map.ys);
  const camera = wireCamera(model, routeAs);
  const { viewAt, fit } = camera;
  const kind = activity.legs[0].kind;
  const flags = whole ? [] : placeFlags(model, splits, kind, camera);
  const sketch = wireSketch(model, map.sketch, wireCover(viewAt, wireFrame(fit)));
  const end = viewAt(wireYaw(endFrame(length), length));
  // Names keep off the tags on the closing card.
  const tagBoxes = flags.flatMap((f) => (f ? [wireFlagBox(end, model, f, f.tag)] : []));
  const names = wireLabels(model, map.sketch, map.areaName, end, nameBox(fit, nameBottom), tagBoxes, mapNames).map(
    (n) => ({
      ...n,
      caps: nameCaps(n.text),
      /** Water names take the water's colour. */
      fill: (a: number) => (n.kind === 'water' ? alpha(t.accent, 0.7 * a) : kit.dim(0.55 * a)),
    }),
  );
  const parkTint = mapColors(t).park;
  const draw = routeDraw(activity, splits, p, whole ? WHOLE_DRAW_FRAMES : WIRE_DRAW_FRAMES);
  const { steps, first, last, duration, reachedAt } = draw;
  // A split's flag rises once it is done: as the line reaches its end, or once it has landed in a steps story.
  const flagAt = splits.map((s) =>
    steps ? reachedAt(s.firstPoint) + WIRE_STEP_FADE : reachedAt(Math.max(s.firstPoint, s.lastPoint - 1)),
  );
  const paces = splits.map((s) => formatPace(kind, s.speed));
  const lifted = model.height > 0;
  const risenAt = reachedAt(last) + WIRE_RISE_FRAMES;
  // Per point, the frame the drawing reached it: the route rises out of the ground behind the drawing head.
  const reached = model.pts.map((_, i) => reachedAt(i));
  const header = routeHeader(kit, activity, map);
  const live = liveStats(kit, activity, splits);
  const totals = routeTotals(kit, activity, splits, showHr, p.beat);
  const chartColorsOf = whole ? chartColors(kit, splits) : colors;
  const chart = whole ? splitsChart(kit, splits, kind, chartColorsOf, showHr) : null;
  const nameFace = kit.body('strong');

  /** The sketch's rings and the names, seen from `v`: the map flat on the ground. */
  function ground(v: ReturnType<typeof viewAt>): Node[] {
    const out: Node[] = [];
    const near = wireSketchPaths(v, sketch.near);
    // With the streets drawn, the grid steps back to a faint frame of reference.
    const gridStrength = near.street || near.major ? 0.5 : 1;
    // Far grid lines fade, which is all the depth cue the scene needs.
    for (const l of wireGrid(model, v))
      out.push({
        type: 'path',
        d: l.d,
        stroke: kit.dim(0.16 * gridStrength * (1 - l.depth * 0.75)),
        width: 1.5,
        ...round,
      });
    // The map as a sketch on the ground: full strength on the grid where the workout was, faint around it.
    const rings = [
      [wireSketchPaths(v, sketch.edge), EDGE_SKETCH],
      [wireSketchPaths(v, sketch.far), FAR_SKETCH],
      [near, 1],
    ] as const;
    for (const [m, a] of rings) {
      // Parks and woods: one path, so pieces that overlap across tiles tint once.
      if (m.area) out.push({ type: 'path', d: m.area, fill: alpha(parkTint, 0.85 * a) });
      const line = (d: string, stroke: string, width: number) => {
        if (d) out.push({ type: 'path', d, stroke, width, ...round });
      };
      line(m.green, kit.dim(0.14 * a), 1);
      line(m.building, kit.dim(0.16 * a), 1);
      line(m.water, alpha(t.accent, 0.4 * a), 1.5);
      line(m.street, kit.dim(0.2 * a), 1);
      line(m.major, kit.dim(0.34 * a), 1.5);
    }
    // Names stay upright, pinned to their spot on the ground as it turns.
    for (const n of names) {
      const [x, y] = wireScreen(v, [n.at[0], n.at[1], 0]);
      const room = Math.min(y - NAME_TOP, nameBottom - y, x - NAME_SIDE, WIDTH - NAME_SIDE - x);
      const a = NAME_STRENGTH[n.ring] * Math.max(0, Math.min(1, room / NAME_FADE + 1));
      if (a <= 0) continue;
      out.push(
        ...svgRuns(
          [{ text: n.caps, face: nameFace, size: WIRE_LABEL_SIZE, tracking: 0.16, fill: n.fill(a) }],
          x,
          y + 8,
          'middle',
        ),
      );
    }
    return out;
  }

  return storyScene(kit, activity, {
    frames: p.durationFrames,
    frame(frame): StoryFrame {
      const v = viewAt(wireYaw(frame, length));
      const { progress, reach, stepIn, ran, drawing } = draw.at(frame);
      // The route draws flat on the grid and rises out of it to its elevation, each point a moment after the
      // line reaches it (each split as it lands, in a steps story), so it stands up behind the drawing head.
      const route = frame >= risenAt ? model : wireLift(model, (i) => wireRise(frame - reached[i]));
      const started = frame >= p.introEnd;
      const { fadeIn, outro } = outroAt(frame, p.beat, totalsStart);
      const nodes: Node[] = [...backdrop(t, frame, { opacity: fadeIn * (1 - outro * 0.6), glowAt: ART_CENTER })];

      if (fadeIn > 0) {
        const art: Node[] = ground(v);
        if (lifted)
          art.push({
            type: 'path',
            d: wireRoute(model, v, first, reach, true),
            stroke: kit.dim(0.24),
            width: 2,
            ...round,
          });
        splits.forEach((s, k) => {
          const to = Math.min(s.lastPoint, reach);
          const u = stepIn(k);
          if (to <= s.firstPoint || u <= 0) return;
          const d = wireCurtain(route, v, s.firstPoint, to, CURTAIN_EVERY);
          if (d) art.push({ type: 'path', d, stroke: withAlpha(colors[k], 0.3 * u), width: 1.5, ...round });
        });
        splits.forEach((s, k) => {
          const to = Math.min(s.lastPoint, reach);
          const u = stepIn(k);
          if (to <= s.firstPoint || u <= 0) return;
          const line = routeStroke(t, wireRoute(route, v, s.firstPoint, to), {
            color: colors[k],
            width: WIRE_ROUTE_WIDTH,
          });
          art.push(u >= 1 ? { type: 'group', children: line } : { type: 'group', opacity: u, children: line });
        });
        // Each done split's flag: a post up from its point, the km badge and pace on top, smaller when far.
        const marks = flags
          .flatMap((f, k) => {
            const since = Math.min(1000, frame - flagAt[k]);
            const foot = f && since >= 0 ? route.pts[f.at] : null;
            if (!f || !foot) return [];
            const grow = easeOutCubic(Math.min(1, since / LEADER_FRAMES));
            const top: Vec3 = [foot[0], foot[1], foot[2] + (f.top - foot[2]) * grow];
            return [{ k, f, foot, top, since, depth: wireDepth(v, top) }];
          })
          // Far flags first, so near ones draw over them.
          .sort((a, b) => b.depth - a.depth);
        for (const { k, f, foot, top, since } of marks) {
          const [fx, fy] = wireScreen(v, foot);
          const [tx, ty] = wireScreen(v, top);
          const s = wireFlagScale(v, top);
          const size = f.tag.size * s;
          const tagIn = ramp(since, LEADER_FRAMES * 0.6, LEADER_FRAMES + 6);
          art.push(
            { type: 'path', d: `M${fx} ${fy}L${tx} ${ty}`, stroke: colors[k], width: 2.5 * s, ...round },
            { type: 'path', d: circlePath(fx, fy, 5), fill: colors[k] },
          );
          if (tagIn > 0)
            art.push({
              type: 'group',
              opacity: tagIn,
              children: paceTag(kit, {
                x: tx,
                y: ty - size / 2,
                size,
                color: colors[k],
                km: badgeText(splits[k]),
                pace: paces[k],
                side: f.side,
                gap: FLAG_TEXT_GAP * s,
                halo: true,
              }),
            });
        }
        const head = drawing ? wirePointAt(route, reach) : null;
        if (head) {
          const [hx, hy] = wireScreen(v, head);
          art.push(
            { type: 'path', d: circlePath(hx, hy, 16), fill: alpha(t.accent, 0.22) },
            { type: 'path', d: circlePath(hx, hy, 6), fill: t.ink },
          );
        }
        // The finished route moves up and fits the room above the totals, as big as it fits.
        nodes.push({
          type: 'group',
          x: fit.x * outro,
          y: fit.y * outro,
          scale: 1 + (fit.scale - 1) * outro,
          opacity: fadeIn,
          children: art,
        });
      }

      const head = header(movingAt(activity, duration * progress), 1 - outro, p.beat === 'card' ? fadeIn : 1);
      nodes.push(...head.nodes);
      if (outro < 1 && chart) nodes.push(...chart(ran, (started ? 1 : 0) * (1 - outro)));
      if (outro < 1) nodes.push(...live(progress, (started ? 1 : 0) * (1 - outro)));
      if (outro < 1 && map.sketch) nodes.push(...mapCorner(kit, fadeIn * (1 - outro)));
      const closing = frame >= totalsStart;
      if (closing) nodes.push(...totals(frame - totalsStart, chartColorsOf));
      return { nodes, credit: head.credit, closing };
    },
  });
}

export { faded };
