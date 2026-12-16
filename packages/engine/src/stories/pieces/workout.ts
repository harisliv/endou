// A workout (PiecesStory.tsx Workout): warm-up, rests and cool-down stay off the map. Each group of similar reps
// lands once, in one colour, where it was run (eight laps of a track are one track), with its letter beside it
// and its averages underneath. It is all done within 10 s at every length.

import { groupLetter, lapGroups, mainSpan, type LapGroup } from '@endou/core/laps';
import { movingAt, type LegKind } from '@endou/core/model';
import { lapStarts } from '@endou/core/story/effects';
import { formatPace, formatReps } from '@endou/core/story/format';
import { GROUP_BADGE_R, layoutGroups, partialPolyline, type GroupPiece } from '@endou/core/story/piecesLayout';
import { pathBetween } from '@endou/core/story/route';
import { alpha, casing, onColor } from '@endou/core/story/themes';
import { FPS, pacing } from '@endou/core/story/timeline';
import { circlePath, type Node } from '../../drawlist';
import {
  backdrop,
  cardEntrances,
  entrance,
  LEFT,
  LINE,
  RIGHT,
  routeStroke,
  storyScene,
  withAlpha,
  type Kit,
  type Pose,
  type StoryFrame,
} from '../../shell';
import { face, lineOfRuns, measure, type Run } from '../../text';
import { CHAIN_SPREAD_FRAMES, drawnEnd, landFlash, landing, rangesCenter, type FlatProps } from './flat';
import {
  ART_CENTER,
  easeOutCubic,
  LEADER_FRAMES,
  mapCredit,
  mixedLine,
  movingTime,
  outroAt,
  ramp,
  routeHeader,
  STEP_SPREAD_FRAMES,
  anchoredRuns,
  svgRuns,
} from './parts';

/** A workout's groups land this many frames apart, and its totals arrive here so it is all over by 10 s. */
const GROUP_STAGGER_FRAMES = 18;
const WORKOUT_TOTALS_START = Math.round(6 * FPS);
/** A group's line, and how much wider it gets for each later group drawn over it, up to a total. */
const GROUP_STROKE = 12;
const GROUP_BAND = 14;
const GROUP_BAND_TOTAL = 42;
/** Group rows under the map while the groups land, and on the totals card. */
const GROUP_ROWS_TOP = 1440;
const GROUP_ROWS_HEIGHT = 240;
const TOTALS_ROWS_TOP = 1240;
const TOTALS_ROWS_HEIGHT = 270;

/** Frame a workout's totals card arrives: 6 s, or sooner in a shorter story. */
export const workoutTotalsStart = (length: Parameters<typeof pacing>[0]) =>
  Math.max(0, Math.min(WORKOUT_TOTALS_START, pacing(length).outroEnd));

const STILL: Pose = { opacity: 1, x: 0, y: 0, scale: 1, scaleY: 1, rotate: 0 };

/**
 * One row per group (GroupRows): its letter, "4 × 400 m", the average pace and heart rate (or power) of its
 * reps. CSS: a column of rows `row` px high (at most 80), each a flex row centred on its middle with gaps of
 * 0.3 row: the letter's circle, the reps taking the room left, the pace, and the heart rate at least 2.6 sizes wide.
 */
function groupRows(
  kit: Kit,
  groups: LapGroup[],
  colors: string[],
  kind: LegKind,
  showHr: boolean,
  top: number,
  height: number,
) {
  const t = kit.t;
  const row = Math.min(80, height / Math.max(1, groups.length));
  const size = row * 0.62;
  const r = row * 0.4;
  const gap = row * 0.3;
  const bold = kit.display('bold');
  const medium = kit.display('medium');
  const heavy = kit.display('heavy');
  const valuePx = kit.fs(size);
  const unitPx = kit.fs(size * 0.5);
  const one = mixedLine([{ face: bold, size: valuePx }]);
  const two = mixedLine([
    { face: bold, size: valuePx },
    { face: medium, size: unitPx },
  ]);
  const width = (runs: Run[]) =>
    runs.reduce((w, x, i) => w + (i ? (x.gap ?? 0) : 0) + measure(face(x.face), x.text, x.size, x.tracking), 0);
  const rows = groups.map((g, k) => {
    const y = top + k * row;
    const pace = formatPace(kind, g.speed);
    const hr = showHr ? g.avgHr : null;
    const end: Run[] | null =
      hr !== null
        ? [
            { text: String(hr), face: bold, size: valuePx, fill: kit.hrColor(hr) },
            { text: 'bpm', face: medium, size: unitPx, fill: kit.dim(0.6), gap: 6 },
          ]
        : g.avgWatts !== null
          ? [
              { text: String(g.avgWatts), face: bold, size: valuePx, fill: t.ink },
              { text: 'W', face: medium, size: unitPx, fill: kit.dim(0.6), gap: 6 },
            ]
          : null;
    const paceRuns: Run[] = [
      { text: pace.value, face: bold, size: valuePx, fill: t.ink },
      { text: pace.unit, face: medium, size: unitPx, fill: kit.dim(0.6), gap: 6 },
    ];
    const lineY = y + (row - two.height) / 2 + two.baseline;
    const nodes: Node[] = [];
    let right = RIGHT;
    if (end) {
      nodes.push(...anchoredRuns(end, RIGHT, lineY, 'end'));
      right = RIGHT - Math.max(width(end), size * 2.6) - gap;
    }
    const paceLeft = right - width(paceRuns);
    nodes.push(...anchoredRuns(paceRuns, right, lineY, 'end'));
    nodes.push(
      ...lineOfRuns(
        [{ text: formatReps(kind, g.laps.length, g.distance, g.seconds), face: bold, size: valuePx, fill: t.ink }],
        {
          left: LEFT + 2 * r + gap,
          right: paceLeft - gap,
          y: y + (row - one.height) / 2 + one.baseline,
        },
      ).nodes,
    );
    // The letter's circle, with its letter on it: one group, so it fades as one.
    const badgeTop = y + (row - 2 * r) / 2;
    const badge: Node = {
      type: 'group',
      children: [
        { type: 'path', d: circlePath(LEFT + r, badgeTop + r, r), fill: colors[k] },
        ...svgRuns(
          [{ text: groupLetter(g.group), face: heavy, size: kit.fs(r * 1.1), fill: onColor(colors[k]) }],
          LEFT + r,
          badgeTop + r * 1.38,
          'middle',
        ),
      ],
    };
    return { nodes: [badge, ...nodes], y };
  });
  return (pose: (k: number) => Pose): Node[] =>
    rows.flatMap((x, k) => {
      const p = pose(k);
      return p.opacity <= 0 ? [] : [entrance(p, x.nodes, { left: LEFT, top: x.y, height: row })];
    });
}

export function flatWorkout(kit: Kit, { activity, map, showHr, length, mapImage }: FlatProps) {
  const t = kit.t;
  const p = pacing(length);
  const steps = p.beat === 'steps';
  const totalsStart = workoutTotalsStart(length);
  const effect = kit.effects.laps;
  const groups = lapGroups(activity);
  const colors = groups.map((_, k) => t.palette[k % t.palette.length]);
  const pieces = layoutGroups(map, groups);
  const paths = pieces.map((g) => g.ranges.map(([a, b]) => pathBetween(map, a, b)).join(''));
  const span = mainSpan(activity);
  const ghost = span ? pathBetween(map, span[0], span[1]) : '';
  const centers = pieces.map((g) => rangesCenter(map, g.ranges));
  const { starts, frames: landFrames } = lapStarts(
    p.introEnd,
    pieces.map((g) => g.visible),
    effect,
    GROUP_STAGGER_FRAMES,
    steps ? STEP_SPREAD_FRAMES : CHAIN_SPREAD_FRAMES,
  );
  const lastLanding = Math.max(...starts) + landFrames;
  // A group with later ones run over it is drawn wider, so it shows as a band around them. The theme's route
  // stroke adds its own outline that would hide the bands, so groups sharing ground are plain lines.
  const banded = pieces.some((g) => g.under > 0);
  const step = Math.min(GROUP_BAND, GROUP_BAND_TOTAL / Math.max(1, pieces.length - 1));
  const width = (g: GroupPiece) => GROUP_STROKE + g.under * step;
  const kind = activity.legs[0].kind;
  const under = alpha(casing(t), 0.85);
  const header = routeHeader(kit, activity, map);
  const liveRows = groupRows(kit, groups, colors, kind, showHr, GROUP_ROWS_TOP, GROUP_ROWS_HEIGHT);
  const cardRows = groupRows(kit, groups, colors, kind, showHr, TOTALS_ROWS_TOP, TOTALS_ROWS_HEIGHT);
  const clock = movingTime(kit, activity.moving);
  const credit = mapCredit(kit);
  const layer = mapImage ? map.layers[0] : undefined;
  const basemap: Node | null = layer
    ? { type: 'image', id: 'map', x: layer.rect.x, y: layer.rect.y, w: layer.rect.w, h: layer.rect.h }
    : null;

  /** A group's letter beside where it was run, joined to the route by a short line (GroupMark). */
  function groupMark(k: number, since: number): Node[] {
    const g = pieces[k];
    const color = colors[k];
    const [ax, ay] = g.anchor;
    const [bx, by] = g.badge;
    const len = Math.hypot(bx - ax, by - ay);
    // The line stops at the badge's edge.
    const reach = len > GROUP_BADGE_R ? (len - GROUP_BADGE_R) / len : 0;
    const line = partialPolyline(
      [
        [ax, ay],
        [ax + (bx - ax) * reach, ay + (by - ay) * reach],
      ],
      easeOutCubic(Math.min(1, since / LEADER_FRAMES)),
    );
    const badgeIn = ramp(since, LEADER_FRAMES * 0.5, LEADER_FRAMES + 4);
    const nodes: Node[] = [
      { type: 'path', d: circlePath(ax, ay, 7), fill: color, stroke: casing(t), width: 3 },
      { type: 'path', d: line, stroke: color, width: 4, cap: 'round' },
    ];
    if (badgeIn > 0)
      nodes.push({
        type: 'group',
        opacity: badgeIn,
        children: [
          { type: 'path', d: circlePath(bx, by, GROUP_BADGE_R), fill: color, stroke: casing(t), width: 4 },
          ...svgRuns(
            [
              {
                text: groupLetter(groups[k].group),
                face: kit.display('heavy'),
                size: kit.fs(GROUP_BADGE_R * 1.1),
                fill: onColor(color),
              },
            ],
            bx,
            by + GROUP_BADGE_R * 0.38,
            'middle',
          ),
        ],
      });
    return nodes;
  }

  return storyScene(kit, activity, {
    frames: p.durationFrames,
    frame(frame): StoryFrame {
      const progress = easeOutCubic(ramp(frame, p.introEnd, lastLanding));
      const { fadeIn, outro, cy, art } = outroAt(frame, p.beat, totalsStart);
      // The live rows are gone before the totals card and its credit come in below them.
      const rowsOut = 1 - ramp(frame, totalsStart - 8, totalsStart);
      const nodes: Node[] = [
        ...backdrop(t, frame, { opacity: fadeIn * (1 - outro * 0.6), glowAt: [ART_CENTER[0], cy] }),
      ];
      if (basemap && fadeIn > 0) nodes.push(art([basemap]));
      if (fadeIn > 0) {
        const artwork: Node[] = [];
        if (ghost)
          artwork.push({ type: 'path', d: ghost, stroke: alpha(t.ink, 0.08), width: 10, cap: 'round', join: 'round' });
        // Outlines first, so a wider group's colour shows as a band around the narrower ones run over it.
        for (const pass of ['casing', 'line'] as const)
          pieces.forEach((g, k) => {
            if (!g.visible || frame < starts[k]) return;
            const e = landing(effect, frame, starts[k], landFrames, g.from, centers[k]);
            if (e.opacity <= 0) return;
            const flash = landFlash(frame, starts[k] + landFrames);
            // Trace and relay draw each rep of the group from its start, all reps together.
            const d =
              e.draw >= 1 ? paths[k] : g.ranges.map(([a, b]) => pathBetween(map, a, drawnEnd(a, b, e.draw))).join('');
            const round = { cap: 'round', join: 'round' } as const;
            artwork.push(
              e.group(
                pass === 'casing'
                  ? [{ type: 'path', d, stroke: under, width: width(g) + 6, ...round }]
                  : banded
                    ? [
                        { type: 'path', d, stroke: colors[k], width: width(g), ...round },
                        ...(flash > 0
                          ? [
                              {
                                type: 'path',
                                d,
                                stroke: withAlpha('#ffffff', flash),
                                width: width(g),
                                ...round,
                              } as Node,
                            ]
                          : []),
                      ]
                    : routeStroke(t, d, { color: colors[k], width: width(g), flash }),
              ),
            );
          });
        // Letters go on top, so a later group's line never covers an earlier group's badge.
        pieces.forEach((g, k) => {
          if (g.visible && frame >= starts[k] + landFrames)
            artwork.push(...groupMark(k, frame - starts[k] - landFrames));
        });
        nodes.push(art(artwork));
      }

      const h = header(movingAt(activity, activity.duration * progress), 1 - outro, p.beat === 'card' ? fadeIn : 1);
      nodes.push(...h.nodes);
      if (rowsOut > 0)
        nodes.push(
          ...liveRows((k) => {
            const landed = starts[k] + landFrames;
            const v = ramp(frame, landed - 4, landed + 6);
            return { ...STILL, opacity: v * rowsOut, y: (1 - v) * 16 };
          }),
        );
      const closing = frame >= totalsStart;
      if (closing) {
        // WorkoutTotals: the whole session's time, then each group's averages, under the finished map.
        const { countUp, appear } = cardEntrances(frame - totalsStart, p.beat, kit.effects.totals);
        nodes.push(
          ...clock.draw(appear, countUp),
          ...cardRows((k) => appear(16 + k * 4)),
          entrance(appear(40), [credit.text], { left: LEFT, top: credit.top, height: 22 * LINE }),
        );
      }
      return { nodes, credit: h.credit, closing };
    },
  });
}
