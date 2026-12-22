import { useMemo } from 'react';
import { AbsoluteFill, Easing, Img, interpolate, useCurrentFrame } from 'remotion';
import { isPrism } from '@endou/core/story/select';
import { groupLetter, isWorkout, lapGroups, mainSpan, type LapGroup } from '@endou/core/laps';
import { movingAt, type Activity } from '@endou/core/model';
import { lapStarts, type LapEffect, type StoryEffects } from '@endou/core/story/effects';
import { nameCaps, type MapNames } from '@endou/core/story/mapNames';
import { MAX_PHOTOS, type StoryPhoto } from '@endou/core/story/photos';
import { alpha, BODY_FONTS, casing, dim, mapColors, onColor, ramp, type Theme } from '@endou/core/story/themes';
import type { StoryMap } from '../map/buildMap';
import type { Weather } from '@endou/core/weather';
import { computeSplits, elevationProfile, relativeSpeeds, type Split, type SplitBy } from '@endou/core/splits';
import { formatClock, formatDistance, formatPace, formatReps, type Pace } from '@endou/core/story/format';
import {
  GROUP_BADGE_R,
  layoutGroups,
  layoutPieces,
  LEFT_BADGE_X,
  partialPolyline,
  RIGHT_BADGE_X,
  WHOLE_ROUTE_BOX,
  type GroupPiece,
  type Piece,
} from '@endou/core/story/piecesLayout';
import { dotXY, pathBetween } from '@endou/core/story/route';
import {
  activityTitle,
  endFrame,
  FPS,
  HEIGHT,
  pacing,
  pointAt,
  stepProgress,
  WIDTH,
  type Beat,
  type Pacing,
  type StoryLength,
} from '@endou/core/story/timeline';
import {
  wireCardFit,
  wireCover,
  wireCurtain,
  wireDepth,
  type WireFit,
  type WireFlag,
  wireFlagBox,
  wireFlagRoom,
  wireFlags,
  wireFlagScale,
  wireGrid,
  wireLabels,
  WIRE_LABEL_SIZE,
  wireLift,
  wireFlagSpots,
  wireModel,
  type WireModel,
  wirePointAt,
  wireRoute,
  wireRouteRect,
  wireScreen,
  wireSketch,
  wireSketchPaths,
  type WireTag,
  wireView,
  wireYaw,
} from '@endou/core/story/wire';
import { PrismStory } from './PrismStory';
import { cornerFit, PHOTO_ART_BOX, PhotoLayer } from './photos';
import {
  Backdrop,
  bodyFamily,
  CARD_FADE,
  useCardEntrances,
  useEffects,
  CreditRow,
  display,
  RouteStroke,
  SIDE,
  smallCaps,
  SourceCredits,
  Stat,
  storyRoot,
  svgDisplay,
  StoryProviders,
  useHrColor,
  useTheme,
} from './ui';

export type PiecesStoryProps = {
  activity: Activity;
  map: StoryMap;
  splitBy: SplitBy;
  showHr: boolean;
  theme: Theme;
  /** Max heart rate the Garmin zone colours are drawn from. */
  maxHr: number;
  /** Animation effects per section; the defaults when left out. */
  effects?: StoryEffects;
  /** The weather during the activity, shown under the title; outdoor stories only. */
  weather?: Weather | null;
  length: StoryLength;
  /** Split by split in the palette (the default), or the whole route as one line with its splits charted under it. */
  draw?: RouteDraw;
  /** Which names the wireframe's map shows; the defaults when left out. */
  mapNames?: MapNames;
  /** Pictures the story ends on, behind the totals; none when left out. */
  photos?: StoryPhoto[];
};
export type RouteDraw = 'splits' | 'whole';
/** Frames between one piece setting off and the next, so they arrive almost together. */
const STAGGER_FRAMES = 4;
/** However many pieces there are, the last one sets off within this many frames of the first. */
const MAX_SPREAD_FRAMES = 48;
/** In a steps story the pieces land one after another, this many frames apart. */
const STEP_STAGGER_FRAMES = 8;
/** However many pieces a steps story has, the last one starts within this many frames of the first. */
const STEP_SPREAD_FRAMES = 150;
/** A chained lap effect (relay) lands every piece end to end within this many frames: the route in about 3 s. */
const CHAIN_SPREAD_FRAMES = 90;
/** Frames its callout line takes to draw once it has landed. */
const LEADER_FRAMES = 10;
const LIVE_TOP = 1440;
/** The finished route holds until here (or the story's own totals frame, if sooner), then makes room for the totals. */
const TOTALS_START = Math.round(10 * FPS);
/** The finished artwork shrinks to this and moves up to make room for the totals. */
const OUTRO_SCALE = 0.56;
const OUTRO_CENTER_Y = 730;
const ART_CENTER: [number, number] = [WIDTH / 2, 960];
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
const TOTALS_ROWS_HEIGHT = 270;

const stroke = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

/** Whether the story shows a workout's groups of reps, once each, instead of every lap. */
const showsGroups = ({
  activity,
  splitBy,
  theme,
  draw,
}: Pick<PiecesStoryProps, 'activity' | 'splitBy' | 'theme' | 'draw'>) =>
  theme.layout === 'pieces' && draw !== 'whole' && splitBy === 'laps' && isWorkout(activity);

/** Frame the totals card arrives: a workout's at 6 s, the others' at 10 s, or sooner in a shorter story. */
export function piecesTotalsStart(props: Pick<PiecesStoryProps, 'activity' | 'splitBy' | 'theme' | 'draw' | 'length'>) {
  if (isPrism(props.theme.layout)) return pacing(props.length).outroEnd;
  const start = showsGroups(props) ? WORKOUT_TOTALS_START : TOTALS_START;
  return Math.max(0, Math.min(start, pacing(props.length).outroEnd));
}

export const PiecesStory: React.FC<PiecesStoryProps> = ({ theme, maxHr, effects, weather, ...props }) => (
  <StoryProviders theme={theme} maxHr={maxHr} effects={effects} weather={weather}>
    {isPrism(theme.layout) ? (
      <PrismStory {...props} />
    ) : theme.layout === 'wire' ? (
      <Wire {...props} />
    ) : props.draw === 'whole' ? (
      <Whole {...props} />
    ) : showsGroups({ ...props, theme }) ? (
      <Workout {...props} />
    ) : (
      <Pieces {...props} />
    )}
  </StoryProviders>
);

/**
 * The fade-in, and the finished artwork shrinking up to make room for the totals, or into the top-right
 * `corner` when a photo takes the frame.
 */
function useOutro(
  frame: number,
  beat: Beat,
  totalsStart: number,
  { center = ART_CENTER, to = OUTRO_SCALE, toY = OUTRO_CENTER_Y } = {},
  corner: ReturnType<typeof cornerFit> | null = null,
) {
  // The 5-second card fades in slowly, all at once.
  const fadeIn = interpolate(frame, [0, beat === 'card' ? CARD_FADE : 18], [0, 1], { extrapolateRight: 'clamp' });
  // Without a journey the totals arrive with the artwork already in its place above them.
  const outro =
    totalsStart <= 0
      ? 1
      : interpolate(frame, [totalsStart, totalsStart + 20], [0, 1], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
          easing: Easing.inOut(Easing.cubic),
        });
  const scale = 1 - (1 - (corner ? corner.s : to)) * outro;
  // Where the artwork's centre is now; the street map behind it follows.
  const cx = corner ? center[0] + (corner.s * center[0] + corner.tx - center[0]) * outro : center[0];
  const cy = center[1] + ((corner ? corner.s * center[1] + corner.ty : toY) - center[1]) * outro;
  const artTransform = `translate(${cx} ${cy}) scale(${scale}) translate(${-center[0]} ${-center[1]})`;
  // Lines get thicker as the artwork goes into the corner, so the small route still reads over a photo.
  const thick = corner ? 1 + (Math.max(1, 0.6 / corner.s) - 1) * outro : 1;
  return { fadeIn, outro, scale, cx, cy, artTransform, thick };
}

/** The photos the story ends on, if any. */
const endingPhotos = (photos: StoryPhoto[] | undefined) => (photos?.length ? photos.slice(0, MAX_PHOTOS) : null);

/** The corner move for the route between these splits, when the story ends on photos. */
function useCorner(map: StoryMap, splits: { firstPoint: number; lastPoint: number }[], on: boolean) {
  return useMemo(
    () => (on ? cornerFit(map.xs, map.ys, splits[0].firstPoint, splits[splits.length - 1].lastPoint) : null),
    [map, splits, on],
  );
}

/**
 * A piece (or a workout group) `frame` frames into the story, in the picked lap effect: its opacity, an SVG
 * transform about its own centre, and how much of its line is drawn (trace and relay draw it from its start).
 */
function landing(
  effect: LapEffect,
  frame: number,
  start: number,
  frames: number,
  from: number,
  [cx, cy]: [number, number],
) {
  const pose = effect.pose(
    interpolate(frame, [start, start + frames], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }),
  );
  const sx = pose.scale;
  const sy = pose.scale * pose.scaleY;
  const moved = `translate(${from * pose.slide + pose.x} ${pose.y})`;
  const scaled =
    sx === 1 && sy === 1 && pose.rotate === 0
      ? ''
      : ` translate(${cx} ${cy}) rotate(${pose.rotate}) scale(${sx} ${sy}) translate(${-cx} ${-cy})`;
  return { opacity: pose.opacity, transform: moved + scaled, draw: pose.draw };
}

/** The white flash as a piece lands. */
const landFlash = (frame: number, landed: number) =>
  interpolate(frame, [landed - 2, landed + 8], [0.8, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

/** Centre of the points of these index ranges that are on the map, which pop and zoom scale about. */
function rangesCenter(map: StoryMap, ranges: [number, number][]): [number, number] {
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const [a, b] of ranges)
    for (let k = a; k < b; k++) {
      const x = map.xs[k];
      const y = map.ys[k];
      if (x === null || y === null) continue;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  return x0 <= x1 ? [(x0 + x1) / 2, (y0 + y1) / 2] : ART_CENTER;
}

/** The part of a point range drawn so far: its first `draw` share. */
const drawnEnd = (a: number, b: number, draw: number) => (draw >= 1 ? b : a + Math.max(2, Math.ceil((b - a) * draw)));

/** The street map moves and shrinks with the artwork; its edges are already faded into the background. */
function Basemap({
  map,
  scale,
  cx,
  cy,
  opacity,
  center = ART_CENTER,
}: {
  map: StoryMap;
  scale: number;
  cx: number;
  cy: number;
  opacity: number;
  center?: [number, number];
}) {
  const basemap = map.layers[0];
  if (!basemap) return null;
  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: basemap.rect.w,
        height: basemap.rect.h,
        transformOrigin: '0 0',
        transform: `translate(${cx}px, ${cy}px) scale(${scale}) translate(${basemap.rect.x - center[0]}px, ${basemap.rect.y - center[1]}px)`,
        opacity,
      }}
    >
      <Img src={basemap.image} style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%' }} />
    </div>
  );
}

function Pieces({
  activity,
  map,
  splitBy,
  showHr,
  length,
  photos,
}: Omit<PiecesStoryProps, 'theme' | 'maxHr' | 'effects'>) {
  const frame = useCurrentFrame();
  const t = useTheme();
  const p = pacing(length);
  const steps = p.beat === 'steps';
  const totalsStart = Math.min(TOTALS_START, p.outroEnd);
  const effect = useEffects().laps;
  const splits = useMemo(() => computeSplits(activity, splitBy), [activity, splitBy]);
  // One colour per split, cycled, so neighbouring pieces always contrast.
  const colors = useMemo(() => {
    let n = 0;
    return splits.map((s) => (s.rest ? dim(t, 0.4) : t.palette[n++ % t.palette.length]));
  }, [splits, t]);
  const layout = useMemo(() => layoutPieces(map, splits), [map, splits]);
  const paths = useMemo(
    () => layout.pieces.map((p) => (p.visible ? pathBetween(map, p.firstPoint, p.lastPoint) : '')),
    [layout, map],
  );
  const centers = useMemo(
    () => layout.pieces.map((piece) => rangesCenter(map, [[piece.firstPoint, piece.lastPoint]])),
    [layout, map],
  );
  /** Frame each piece sets off, and frames it takes to land; pieces hidden by trimming keep the previous one's slot. */
  const { starts, frames: landFrames } = useMemo(() => {
    const visible = layout.pieces.map((piece) => piece.visible);
    const shown = visible.filter(Boolean).length;
    const gap = steps
      ? Math.min(STEP_STAGGER_FRAMES, STEP_SPREAD_FRAMES / Math.max(1, shown - 1))
      : Math.min(STAGGER_FRAMES, MAX_SPREAD_FRAMES / Math.max(1, shown - 1));
    return lapStarts(p.introEnd, visible, effect, gap, steps ? STEP_SPREAD_FRAMES : CHAIN_SPREAD_FRAMES);
  }, [layout, p, steps, effect]);
  const lastLanding = Math.max(...starts) + landFrames;
  const ghost = useMemo(
    () => pathBetween(map, splits[0].firstPoint, splits[splits.length - 1].lastPoint),
    [map, splits],
  );
  /** Clock and distance count up while the pieces come in. */
  const progress = Easing.out(Easing.cubic)(
    interpolate(frame, [p.introEnd, lastLanding], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }),
  );
  const started = frame >= p.introEnd;
  const shots = endingPhotos(photos);
  const corner = useCorner(map, splits, !!shots);
  const { fadeIn, outro, scale, cx, cy, artTransform, thick } = useOutro(frame, p.beat, totalsStart, {}, corner);

  return (
    <AbsoluteFill style={storyRoot(t)}>
      <Backdrop frame={frame} opacity={fadeIn * (1 - outro * 0.6)} glowAt={[ART_CENTER[0], cy]} />
      <Basemap map={map} scale={scale} cx={cx} cy={cy} opacity={fadeIn} />
      {shots && <PhotoLayer photos={shots} start={totalsStart} length={length} />}
      <svg width={WIDTH} height={HEIGHT} style={{ position: 'absolute', inset: 0 }}>
        <g transform={artTransform} opacity={fadeIn}>
          <path d={ghost} {...stroke} stroke={t.ink} strokeOpacity={0.08} strokeWidth={10 * thick} />

          {/* Too small to read in the corner, so the callouts leave as a photo comes in. */}
          <g opacity={shots ? 1 - outro : undefined}>
            {layout.pieces.map((piece, k) => {
              const landed = starts[k] + landFrames;
              if (!piece.callout || frame < landed) return null;
              return (
                <CalloutMark
                  key={`c${k}`}
                  piece={piece}
                  split={splits[k]}
                  kind={activity.legs[0].kind}
                  color={colors[k]}
                  size={layout.labelSize}
                  since={frame - landed}
                />
              );
            })}
          </g>

          {layout.pieces.map((piece, k) => {
            if (!piece.visible || frame < starts[k]) return null;
            const landed = starts[k] + landFrames;
            const e = landing(effect, frame, starts[k], landFrames, piece.from, centers[k]);
            const d =
              e.draw >= 1
                ? paths[k]
                : pathBetween(map, piece.firstPoint, drawnEnd(piece.firstPoint, piece.lastPoint, e.draw));
            return (
              <g key={`p${k}`} opacity={e.opacity} transform={e.transform}>
                {/* A casing lifts the piece off the street map. */}
                <path d={d} {...stroke} stroke={casing(t)} strokeOpacity={0.85} strokeWidth={16 * thick} />
                <RouteStroke d={d} color={colors[k]} width={10 * thick} flash={landFlash(frame, landed)} />
              </g>
            );
          })}
        </g>
      </svg>

      <Header
        activity={activity}
        map={map}
        seconds={movingAt(activity, (splits[splits.length - 1].end - splits[0].start) * progress)}
        fade={1 - outro}
        labelIn={p.beat === 'card' ? fadeIn : 1}
        keepTitle={!!shots}
      />

      {outro < 1 && (
        <LiveStats activity={activity} splits={splits} progress={progress} opacity={(started ? 1 : 0) * (1 - outro)} />
      )}
      {frame >= totalsStart && (
        <Totals
          activity={activity}
          splits={splits}
          colors={colors}
          showHr={showHr}
          beat={p.beat}
          frame={frame - totalsStart}
        />
      )}
    </AbsoluteFill>
  );
}

/**
 * A workout: warm-up, rests and cool-down stay off the map. Each group of similar reps lands once, in one colour,
 * where it was run (eight laps of a track are one track), with its letter beside it and its averages underneath.
 * It is all done within 10 s at every length.
 */
function Workout({ activity, map, showHr, length, photos }: Omit<PiecesStoryProps, 'theme' | 'maxHr' | 'effects'>) {
  const frame = useCurrentFrame();
  const t = useTheme();
  const p = pacing(length);
  const steps = p.beat === 'steps';
  const totalsStart = Math.min(WORKOUT_TOTALS_START, p.outroEnd);
  const effect = useEffects().laps;
  const groups = useMemo(() => lapGroups(activity), [activity]);
  const colors = useMemo(() => groups.map((_, k) => t.palette[k % t.palette.length]), [groups, t]);
  const pieces = useMemo(() => layoutGroups(map, groups), [map, groups]);
  const paths = useMemo(
    () => pieces.map((g) => g.ranges.map(([a, b]) => pathBetween(map, a, b)).join('')),
    [pieces, map],
  );
  const ghost = useMemo(() => {
    const span = mainSpan(activity);
    return span ? pathBetween(map, span[0], span[1]) : '';
  }, [activity, map]);
  const centers = useMemo(() => pieces.map((g) => rangesCenter(map, g.ranges)), [pieces, map]);
  const { starts, frames: landFrames } = useMemo(
    () =>
      lapStarts(
        p.introEnd,
        pieces.map((g) => g.visible),
        effect,
        GROUP_STAGGER_FRAMES,
        steps ? STEP_SPREAD_FRAMES : CHAIN_SPREAD_FRAMES,
      ),
    [pieces, p, steps, effect],
  );
  const lastLanding = Math.max(...starts) + landFrames;
  const progress = Easing.out(Easing.cubic)(
    interpolate(frame, [p.introEnd, lastLanding], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }),
  );
  const shots = endingPhotos(photos);
  // The warm-up and cool-down stay off this map, so the corner fits the main laps.
  const corner = useMemo(() => {
    const span = mainSpan(activity);
    return shots && span ? cornerFit(map.xs, map.ys, span[0], span[1]) : null;
  }, [activity, map, !!shots]);
  const { fadeIn, outro, scale, cx, cy, artTransform, thick } = useOutro(frame, p.beat, totalsStart, {}, corner);
  // The live rows are gone before the totals card and its credit come in below them.
  const rowsOut = interpolate(frame, [totalsStart - 8, totalsStart], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  // A group with later ones run over it is drawn wider, so it shows as a band around them. The theme's route
  // stroke adds its own outline that would hide the bands, so groups sharing ground are plain lines.
  const banded = pieces.some((g) => g.under > 0);
  const step = Math.min(GROUP_BAND, GROUP_BAND_TOTAL / Math.max(1, pieces.length - 1));
  const width = (g: GroupPiece) => (GROUP_STROKE + g.under * step) * thick;
  const kind = activity.legs[0].kind;

  return (
    <AbsoluteFill style={storyRoot(t)}>
      <Backdrop frame={frame} opacity={fadeIn * (1 - outro * 0.6)} glowAt={[ART_CENTER[0], cy]} />
      <Basemap map={map} scale={scale} cx={cx} cy={cy} opacity={fadeIn} />
      {shots && <PhotoLayer photos={shots} start={totalsStart} length={length} />}
      <svg width={WIDTH} height={HEIGHT} style={{ position: 'absolute', inset: 0 }}>
        <g transform={artTransform} opacity={fadeIn}>
          <path d={ghost} {...stroke} stroke={t.ink} strokeOpacity={0.08} strokeWidth={10 * thick} />
          {/* Outlines first, so a wider group's colour shows as a band around the narrower ones run over it. */}
          {(['casing', 'line'] as const).map((pass) =>
            pieces.map((g, k) => {
              if (!g.visible || frame < starts[k]) return null;
              const landed = starts[k] + landFrames;
              const e = landing(effect, frame, starts[k], landFrames, g.from, centers[k]);
              const flash = landFlash(frame, landed);
              // Trace and relay draw each rep of the group from its start, all reps together.
              const d =
                e.draw >= 1 ? paths[k] : g.ranges.map(([a, b]) => pathBetween(map, a, drawnEnd(a, b, e.draw))).join('');
              return (
                <g key={`${pass}${k}`} opacity={e.opacity} transform={e.transform}>
                  {pass === 'casing' ? (
                    <path
                      d={d}
                      {...stroke}
                      stroke={casing(t)}
                      strokeOpacity={0.85}
                      strokeWidth={width(g) + 6 * thick}
                    />
                  ) : banded ? (
                    <>
                      <path d={d} {...stroke} stroke={colors[k]} strokeWidth={width(g)} />
                      {flash > 0 && (
                        <path d={d} {...stroke} stroke="#ffffff" strokeOpacity={flash} strokeWidth={width(g)} />
                      )}
                    </>
                  ) : (
                    <RouteStroke d={d} color={colors[k]} width={width(g)} flash={flash} />
                  )}
                </g>
              );
            }),
          )}
          {/* Letters go on top, in DOM order, so a later group's line never covers an earlier group's badge. */}
          <g opacity={shots ? 1 - outro : undefined}>
            {pieces.map((g, k) =>
              !g.visible || frame < starts[k] + landFrames ? null : (
                <GroupMark
                  key={`b${k}`}
                  piece={g}
                  group={groups[k]}
                  color={colors[k]}
                  since={frame - starts[k] - landFrames}
                />
              ),
            )}
          </g>
        </g>
      </svg>

      <Header
        activity={activity}
        map={map}
        seconds={movingAt(activity, activity.duration * progress)}
        fade={1 - outro}
        labelIn={p.beat === 'card' ? fadeIn : 1}
        keepTitle={!!shots}
      />

      {rowsOut > 0 && (
        <GroupRows
          groups={groups}
          colors={colors}
          kind={kind}
          showHr={showHr}
          top={GROUP_ROWS_TOP}
          height={GROUP_ROWS_HEIGHT}
          rowStyle={(k) => {
            const v = interpolate(frame, [starts[k] + landFrames - 4, starts[k] + landFrames + 6], [0, 1], {
              extrapolateLeft: 'clamp',
              extrapolateRight: 'clamp',
            });
            return { opacity: v * rowsOut, transform: `translateY(${(1 - v) * 16}px)` };
          }}
        />
      )}
      {frame >= totalsStart && (
        <WorkoutTotals
          activity={activity}
          groups={groups}
          colors={colors}
          showHr={showHr}
          beat={p.beat}
          frame={frame - totalsStart}
        />
      )}
    </AbsoluteFill>
  );
}

/** Frames the route takes to draw in a full story when it is drawn whole, as one line. */
const WHOLE_DRAW_FRAMES = Math.round(7 * FPS);
/** The route drawn whole is centred in its box, and on the closing card shrinks less than the pieces do. */
const WHOLE_OUTRO = {
  center: [WIDTH / 2, (WHOLE_ROUTE_BOX[0][1] + WHOLE_ROUTE_BOX[1][1]) / 2] as [number, number],
  to: 0.72,
  toY: 720,
};

/**
 * How far a route drawn as one line has got. A full story draws it in by time over `frames`, a steps story
 * lands each split whole, one after another, and the shorter stories start with it finished.
 */
function useRouteDraw(activity: Activity, splits: Split[], frame: number, p: Pacing, frames: number) {
  const steps = p.beat === 'steps';
  const first = splits[0].firstPoint;
  const last = splits[splits.length - 1].lastPoint;
  const startT = splits[0].start;
  const duration = splits[splits.length - 1].end - startT;
  const stagger = Math.min(STEP_STAGGER_FRAMES, STEP_SPREAD_FRAMES / Math.max(1, splits.length - 1));
  const stepIn = (k: number) => (steps ? stepProgress(frame - (p.introEnd + k * stagger), stagger) : 1);
  const drawEnd = steps ? p.introEnd + (splits.length - 1) * stagger + WIRE_STEP_FADE : p.introEnd + frames;
  const progress = Easing.inOut(Easing.cubic)(
    interpolate(frame, [p.introEnd, drawEnd], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }),
  );
  /** How far the route has drawn, as a fractional point index. */
  const reach = useMemo(() => {
    if (steps || progress >= 1) return last;
    if (progress <= 0) return first;
    const { i, frac } = pointAt(activity, startT + duration * progress);
    return Math.max(first, Math.min(last, i + frac));
  }, [steps, progress, activity, first, last, startT, duration]);
  /** How much of split `k` is done: as the line runs through it, or as it lands in a steps story. */
  const ran = (k: number) => {
    if (steps) return stepIn(k);
    const s = splits[k];
    return Math.max(0, Math.min(1, (startT + duration * progress - s.start) / Math.max(1e-6, s.end - s.start)));
  };
  /**
   * The frame the drawing reaches point `i`: when the line runs past it in a full story, when its split
   * starts to land in a steps one, at the start in a reveal, and long before the story in the shorter ones.
   */
  const reachedAt = (i: number) => {
    if (p.beat === 'reveal') return 0;
    if (steps) {
      let k = 0;
      while (k + 1 < splits.length && splits[k + 1].firstPoint <= i) k++;
      return p.introEnd + k * stagger;
    }
    if (p.beat !== 'full') return -Infinity;
    const t = activity.points[Math.min(i, activity.points.length - 1)].t;
    const u = Math.max(0, Math.min(1, (t - startT) / Math.max(1e-6, duration)));
    return p.introEnd + unease(u) * (drawEnd - p.introEnd);
  };
  return {
    steps,
    first,
    last,
    duration,
    progress,
    reach,
    stepIn,
    ran,
    reachedAt,
    drawing: !steps && progress > 0 && progress < 1,
  };
}

/** The inverse of the drawing's in-out cubic easing: how far through the draw it reaches progress `p`. */
const unease = (p: number) => (p < 0.5 ? Math.cbrt(p / 4) : 1 - Math.cbrt((1 - p) / 4));

/** The splits chart's bars run along the palette from slow to fast; rests are dimmed. */
function useChartColors(splits: Split[]) {
  const t = useTheme();
  return useMemo(() => relativeSpeeds(splits).map((rel) => (rel === null ? dim(t, 0.45) : ramp(t, rel))), [splits, t]);
}

/**
 * The route drawn whole: one line in the theme's accent, drawing in as it was covered, with nothing flying
 * in to land on it, so a route that crosses itself stays readable. The splits are charted under it instead.
 */
function Whole({
  activity,
  map,
  splitBy,
  showHr,
  length,
  photos,
}: Omit<PiecesStoryProps, 'theme' | 'maxHr' | 'effects'>) {
  const frame = useCurrentFrame();
  const t = useTheme();
  const p = pacing(length);
  const totalsStart = Math.min(TOTALS_START, p.outroEnd);
  const splits = useMemo(() => computeSplits(activity, splitBy), [activity, splitBy]);
  const colors = useChartColors(splits);
  const d = useRouteDraw(activity, splits, frame, p, WHOLE_DRAW_FRAMES);
  const ghost = useMemo(() => pathBetween(map, d.first, d.last), [map, d.first, d.last]);
  const shots = endingPhotos(photos);
  const corner = useCorner(map, splits, !!shots);
  const { fadeIn, outro, scale, cx, cy, artTransform, thick } = useOutro(
    frame,
    p.beat,
    totalsStart,
    WHOLE_OUTRO,
    corner,
  );
  const started = frame >= p.introEnd;
  const head = d.drawing ? dotXY(map, Math.floor(d.reach), d.reach % 1) : null;
  /**
   * The line as stretches: neighbouring splits of one colour that are fully in join into one path, so its
   * casing never cuts across the line where they meet. It is drawn up to the head.
   */
  const stretches: { from: number; to: number; color: string; opacity: number }[] = [];
  splits.forEach((s, k) => {
    const opacity = d.stepIn(k);
    if (opacity <= 0 || d.reach <= s.firstPoint) return;
    const color = s.rest ? dim(t, 0.4) : t.accent;
    // Each stretch reaches into the next split, so the line has no gaps.
    const to = Math.min(map.xs.length, Math.min(s.lastPoint, Math.floor(d.reach)) + 1);
    const prev = stretches[stretches.length - 1];
    if (prev && prev.color === color && prev.opacity === 1 && opacity === 1 && prev.to > s.firstPoint) prev.to = to;
    else stretches.push({ from: s.firstPoint, to, color, opacity });
  });

  return (
    <AbsoluteFill style={storyRoot(t)}>
      <Backdrop frame={frame} opacity={fadeIn * (1 - outro * 0.6)} glowAt={[WHOLE_OUTRO.center[0], cy]} />
      <Basemap map={map} scale={scale} cx={cx} cy={cy} opacity={fadeIn} center={WHOLE_OUTRO.center} />
      {shots && <PhotoLayer photos={shots} start={totalsStart} length={length} />}
      <svg width={WIDTH} height={HEIGHT} style={{ position: 'absolute', inset: 0 }}>
        <g transform={artTransform} opacity={fadeIn}>
          <path d={ghost} {...stroke} stroke={t.ink} strokeOpacity={0.08} strokeWidth={10 * thick} />
          {/* A casing lifts the route off the photo. */}
          {shots && (
            <path d={ghost} {...stroke} stroke={casing(t)} strokeOpacity={0.85 * outro} strokeWidth={16 * thick} />
          )}
          {stretches.map((s) => (
            <g key={s.from} opacity={s.opacity}>
              <RouteStroke
                d={pathBetween(map, s.from, s.to, s.to - 1 === Math.floor(d.reach) ? head : null)}
                color={s.color}
                width={10 * thick}
              />
            </g>
          ))}
          {head && (
            <g>
              <circle cx={head[0]} cy={head[1]} r={18} fill={t.accent} opacity={0.25} />
              <circle cx={head[0]} cy={head[1]} r={8} fill={t.ink} />
            </g>
          )}
        </g>
      </svg>

      <Header
        activity={activity}
        map={map}
        seconds={movingAt(activity, d.duration * d.progress)}
        fade={1 - outro}
        labelIn={p.beat === 'card' ? fadeIn : 1}
        keepTitle={!!shots}
      />

      {outro < 1 && (
        <>
          <SplitsChart
            splits={splits}
            kind={activity.legs[0].kind}
            colors={colors}
            ran={d.ran}
            showHr={showHr}
            opacity={(started ? 1 : 0) * (1 - outro)}
          />
          <LiveStats
            activity={activity}
            splits={splits}
            progress={d.progress}
            opacity={(started ? 1 : 0) * (1 - outro)}
          />
        </>
      )}
      {frame >= totalsStart && (
        <Totals
          activity={activity}
          splits={splits}
          colors={colors}
          showHr={showHr}
          beat={p.beat}
          frame={frame - totalsStart}
        />
      )}
    </AbsoluteFill>
  );
}

/** The splits chart under a route drawn whole: its top, the readout line, and the bars' height. */
const CHART_TOP = 1150;
const CHART_READOUT = 72;
const CHART_BARS = 150;
/** A bar is at least this share of a typical split's width, so a standing rest still shows. */
const CHART_MIN_SHARE = 0.3;
/** Past this many splits only every fifth bar is numbered. */
const CHART_LABEL_ALL = 21;

/**
 * One bar per split, as wide as it was long and as tall as it was fast. Every bar waits as a faint outline
 * and fills from the left as the route runs through its split. The line above reads out the split being run,
 * and the fastest once the route is done.
 */
function SplitsChart({
  splits,
  kind,
  colors,
  ran,
  showHr,
  opacity,
}: {
  splits: Split[];
  kind: Activity['legs'][number]['kind'];
  colors: string[];
  ran: (k: number) => number;
  showHr: boolean;
  opacity: number;
}) {
  const t = useTheme();
  const hrColor = useHrColor();
  const rel = useMemo(() => relativeSpeeds(splits), [splits]);
  const width = WIDTH - 2 * SIDE;
  const gap = splits.length > 30 ? 3 : 6;
  const bars = useMemo(() => {
    const sorted = splits.map((s) => s.distance).sort((a, b) => a - b);
    const typical = sorted[Math.floor(sorted.length / 2)] || 1;
    const weights = splits.map((s) => Math.max(s.distance, typical * CHART_MIN_SHARE));
    const total = weights.reduce((a, b) => a + b, 0);
    const room = width - gap * (splits.length - 1);
    let x = 0;
    return weights.map((wt, k) => {
      const w = (wt / total) * room;
      const h = (rel[k] === null ? 0.12 : 0.3 + 0.7 * rel[k]!) * CHART_BARS;
      const bar = { x, w, h };
      x += w + gap;
      return bar;
    });
  }, [splits, rel, width, gap]);
  const fills = splits.map((_, k) => ran(k));
  const done = fills.every((f) => f >= 1);
  const fastest = splits.reduce((best, s, k) => (!s.rest && s.speed > splits[best].speed ? k : best), 0);
  let shown = 0;
  fills.forEach((f, k) => f > 0 && (shown = k));
  if (done) shown = fastest;
  const split = splits[shown];
  const pace = formatPace(kind, split.speed);
  const hr = showHr ? split.avgHr : null;
  const labelEvery = splits.length <= CHART_LABEL_ALL ? 1 : 5;
  const size = 56;

  return (
    <div style={{ position: 'absolute', left: SIDE, right: SIDE, top: CHART_TOP, opacity }}>
      <div style={{ height: CHART_READOUT, display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
        <span style={{ display: 'flex', alignItems: 'baseline', gap: 20 }}>
          <span style={{ ...smallCaps(t), color: colors[shown] }}>
            {done ? 'FASTEST · ' : ''}
            {split.label}
          </span>
          {split.rest ? (
            <span style={display(t, 'bold', size)}>{formatClock(split.end - split.start, false)}</span>
          ) : (
            <span style={display(t, 'bold', size)}>
              {pace.value}
              <span style={{ ...display(t, 'medium', size * 0.46), color: dim(t, 0.6), marginLeft: 6 }}>
                {pace.unit}
              </span>
            </span>
          )}
        </span>
        {hr !== null && (
          <span style={{ ...display(t, 'bold', size), color: hrColor(hr) }}>
            {hr}
            <span style={{ ...display(t, 'medium', size * 0.46), color: dim(t, 0.6), marginLeft: 6 }}>bpm</span>
          </span>
        )}
      </div>
      <svg width={width} height={CHART_BARS + 44} style={{ display: 'block', overflow: 'visible' }}>
        {bars.map(({ x, w, h }, k) => {
          const s = splits[k];
          const top = CHART_BARS - h;
          const rx = Math.min(6, w / 3);
          const filled = w * fills[k];
          return (
            <g key={k}>
              <rect x={x} y={top} width={w} height={h} rx={rx} fill={dim(t, 0.1)} />
              {filled > 0 && (
                <rect x={x} y={top} width={filled} height={h} rx={Math.min(rx, filled / 2)} fill={colors[k]} />
              )}
              {k === shown && fills[k] > 0 && <circle cx={x + w / 2} cy={top - 14} r={5} fill={t.ink} />}
              {(k + 1) % labelEvery === 0 && w >= 14 && (
                <text
                  x={x + w / 2}
                  y={CHART_BARS + 34}
                  textAnchor="middle"
                  {...svgDisplay(t, 'medium', 24)}
                  fill={dim(t, k === shown ? 0.9 : 0.5)}
                >
                  {s.rest ? 'R' : s.label.replace(/^(KM|LAP) /, '')}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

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

/** The wireframe's camera and the closing card's fit; split by split, they keep room above the route for the flags. */
function wireCamera(model: WireModel, draw: RouteDraw) {
  const lift = draw === 'whole' ? 0 : wireFlagRoom(model);
  const viewAt = wireView(model, draw === 'whole' ? WIRE_WHOLE_BOX : WIRE_BOX, lift);
  return { viewAt, fit: wireCardFit(model, viewAt, WIRE_CARD_BOX, lift) };
}

/** The route-space area the wireframe's map must cover to fill the screen, for fetching its tiles. */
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
/** In a steps story, frames each split takes to fade in. */
const WIRE_STEP_FADE = 10;
/** Frames a point of the wireframe route takes to rise from the ground to its elevation once the line reaches it. */
const WIRE_RISE_FRAMES = 30;
const wireRise = (since: number) =>
  interpolate(since, [0, WIRE_RISE_FRAMES], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.out(Easing.cubic),
  });
/** Route-space pixels between the curtain's drop lines. */
const CURTAIN_EVERY = 14;
const WIRE_ROUTE_WIDTH = 4;
/** Names on the map draw at these strengths in the grid, the near ring and the edge ring: gentler than the lines, so they stay readable. */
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
/** The pace starts this far from the badge. */
const FLAG_TEXT_GAP = 10;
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

/**
 * The wireframe: no map. The route stands up in 3D by its own altitude over a ground grid, drawing split
 * by split in the theme's palette with thin drop lines under it, while it slowly turns like an object on a
 * turntable. As each split is done, a flag rises from its middle: a post above the route with the km badge and
 * pace on top. The camera keeps its distance and never follows the route, so it is never a flyover.
 * Drawn whole, the route is one line in the accent with no split marks, and the splits are charted under it.
 */
function Wire({
  activity,
  map,
  splitBy,
  showHr,
  length,
  draw,
  mapNames,
  photos,
}: Omit<PiecesStoryProps, 'theme' | 'maxHr' | 'effects'>) {
  const frame = useCurrentFrame();
  const t = useTheme();
  const p = pacing(length);
  const whole = draw === 'whole';
  const totalsStart = Math.min(TOTALS_START, p.outroEnd);
  const splits = useMemo(() => computeSplits(activity, splitBy), [activity, splitBy]);
  const colors = useMemo(() => {
    let n = 0;
    return splits.map((s) => (s.rest ? dim(t, 0.4) : whole ? t.accent : t.palette[n++ % t.palette.length]));
  }, [splits, t, whole]);
  const chartColors = useChartColors(splits);
  const nameBottom = whole ? CHART_TOP - 40 : NAME_BOTTOM;
  const model = useMemo(() => wireModel(activity.points, map.xs, map.ys), [activity, map]);
  const camera = useMemo(() => wireCamera(model, whole ? 'whole' : 'splits'), [model, whole]);
  const { viewAt, fit } = camera;
  const v = viewAt(wireYaw(frame, length));
  const grid = useMemo(() => wireGrid(model, v), [model, v]);
  const kind = activity.legs[0].kind;
  const flags = useMemo(
    () => (whole ? [] : placeFlags(model, splits, kind, camera)),
    [whole, model, splits, kind, camera],
  );
  const sketch = useMemo(
    () => wireSketch(model, map.sketch, wireCover(viewAt, wireFrame(fit))),
    [model, map, viewAt, fit],
  );
  const near = wireSketchPaths(v, sketch.near);
  const far = wireSketchPaths(v, sketch.far);
  const edge = wireSketchPaths(v, sketch.edge);
  const names = useMemo(() => {
    const end = viewAt(wireYaw(endFrame(length), length));
    // Names keep off the tags on the closing card.
    const tags = flags.flatMap((f) => (f ? [wireFlagBox(end, model, f, f.tag)] : []));
    return wireLabels(model, map.sketch, map.areaName, end, nameBox(fit, nameBottom), tags, mapNames);
  }, [model, map, viewAt, length, fit, nameBottom, flags, mapNames]);
  const parkTint = useMemo(() => mapColors(t).park, [t]);
  // With the streets drawn, the grid steps back to a faint frame of reference.
  const gridStrength = near.street || near.major ? 0.5 : 1;

  // A steps story lands each split whole, one after another; a full one draws the route in.
  const { steps, first, last, duration, progress, reach, stepIn, ran, reachedAt, drawing } = useRouteDraw(
    activity,
    splits,
    frame,
    p,
    whole ? WHOLE_DRAW_FRAMES : WIRE_DRAW_FRAMES,
  );
  // The route draws flat on the grid and rises out of it to its elevation, each point a moment after the
  // line reaches it (each split as it lands, in a steps story), so it stands up behind the drawing head.
  const risen = frame >= reachedAt(last) + WIRE_RISE_FRAMES;
  const route = risen ? model : wireLift(model, (i) => wireRise(frame - reachedAt(i)));
  const head = drawing ? wirePointAt(route, reach) : null;
  const started = frame >= p.introEnd;
  const { fadeIn, outro } = useOutro(frame, p.beat, totalsStart);
  // The finished route moves up and fits the room above the totals, as big as it fits. With photos it goes
  // into the top-right corner instead, on its own: the grid, the map and the flags leave as the photo comes in.
  const shots = endingPhotos(photos);
  const corner = useMemo(() => (shots ? wireCardFit(model, viewAt, PHOTO_ART_BOX) : null), [model, viewAt, !!shots]);
  const place = corner ?? fit;
  const artTransform = `translate(${place.x * outro} ${place.y * outro}) scale(${1 + (place.scale - 1) * outro})`;
  const thick = corner ? 1 + (Math.max(1, 0.9 / corner.scale) - 1) * outro : 1;
  const ground = shots ? 1 - outro : undefined;
  const lifted = model.height > 0;
  // A split's flag rises once it is done: as the line reaches its end, or once it has landed in a steps story.
  const flagAt = (k: number) =>
    steps
      ? reachedAt(splits[k].firstPoint) + WIRE_STEP_FADE
      : reachedAt(Math.max(splits[k].firstPoint, splits[k].lastPoint - 1));
  const flagMarks = flags
    .flatMap((f, k) => {
      const since = Math.min(1000, frame - flagAt(k));
      const foot = f && since >= 0 ? route.pts[f.at] : null;
      if (!f || !foot) return [];
      const grow = Easing.out(Easing.cubic)(Math.min(1, since / LEADER_FRAMES));
      const top: [number, number, number] = [foot[0], foot[1], foot[2] + (f.top - foot[2]) * grow];
      return [{ k, f, foot, top, since, depth: wireDepth(v, top) }];
    })
    // Far flags first, so near ones draw over them.
    .sort((a, b) => b.depth - a.depth);

  return (
    <AbsoluteFill style={storyRoot(t)}>
      <Backdrop frame={frame} opacity={fadeIn * (1 - outro * 0.6)} glowAt={ART_CENTER} />
      {shots && <PhotoLayer photos={shots} start={totalsStart} length={length} />}
      <svg width={WIDTH} height={HEIGHT} style={{ position: 'absolute', inset: 0 }}>
        <g transform={artTransform} opacity={fadeIn}>
          <g opacity={ground}>
            {/* Far grid lines fade, which is all the depth cue the scene needs. */}
            {grid.map((l, k) => (
              <path
                key={`g${k}`}
                d={l.d}
                {...stroke}
                stroke={dim(t, 0.16 * gridStrength * (1 - l.depth * 0.75))}
                strokeWidth={1.5}
              />
            ))}
            {/*
            The map as a sketch on the ground: hairline streets, slightly stronger main roads, water in the accent.
            Full strength on the grid where the workout was, faint in the wide ring around it.
          */}
            {(
              [
                [edge, EDGE_SKETCH],
                [far, FAR_SKETCH],
                [near, 1],
              ] as const
            ).map(([m, a], k) => {
              return (
                <g key={`s${k}`}>
                  {/* Parks and woods: one path, so pieces that overlap across tiles tint once. */}
                  {m.area && <path d={m.area} fill={parkTint} fillOpacity={0.85 * a} />}
                  {m.green && <path d={m.green} {...stroke} stroke={dim(t, 0.14 * a)} strokeWidth={1} />}
                  {m.building && <path d={m.building} {...stroke} stroke={dim(t, 0.16 * a)} strokeWidth={1} />}
                  {m.water && <path d={m.water} {...stroke} stroke={alpha(t.accent, 0.4 * a)} strokeWidth={1.5} />}
                  {m.street && <path d={m.street} {...stroke} stroke={dim(t, 0.2 * a)} strokeWidth={1} />}
                  {m.major && <path d={m.major} {...stroke} stroke={dim(t, 0.34 * a)} strokeWidth={1.5} />}
                </g>
              );
            })}
            {/* Names stay upright, pinned to their spot on the ground as it turns. */}
            {names.map((n) => {
              const [x, y] = wireScreen(v, [n.at[0], n.at[1], 0]);
              const room = Math.min(y - NAME_TOP, nameBottom - y, x - NAME_SIDE, WIDTH - NAME_SIDE - x);
              const a = NAME_STRENGTH[n.ring] * Math.max(0, Math.min(1, room / NAME_FADE + 1));
              if (a <= 0) return null;
              const text = {
                fontFamily: bodyFamily(t),
                fontWeight: BODY_FONTS[t.body].strong,
                fontSize: WIRE_LABEL_SIZE,
                letterSpacing: '0.16em',
                textAnchor: 'middle',
              } as const;
              // Water names take the water's colour.
              const fill = n.kind === 'water' ? alpha(t.accent, 0.7 * a) : dim(t, 0.55 * a);
              return (
                <text key={`n${n.kind}:${n.text}`} x={x} y={y + 8} {...text} fill={fill}>
                  {nameCaps(n.text)}
                </text>
              );
            })}
          </g>
          {lifted && (
            <path
              d={wireRoute(model, v, first, reach, true)}
              {...stroke}
              stroke={dim(t, 0.24)}
              strokeWidth={2 * thick}
            />
          )}
          {splits.map((s, k) => {
            const to = Math.min(s.lastPoint, reach);
            const u = stepIn(k);
            if (to <= s.firstPoint || u <= 0) return null;
            return (
              <path
                key={`c${k}`}
                d={wireCurtain(route, v, s.firstPoint, to, CURTAIN_EVERY)}
                {...stroke}
                stroke={colors[k]}
                strokeOpacity={0.3 * u}
                strokeWidth={1.5 * thick}
              />
            );
          })}
          {/* A casing lifts the route off the photo. */}
          {shots && outro > 0 && (
            <path
              d={wireRoute(route, v, first, reach)}
              {...stroke}
              stroke={casing(t)}
              strokeOpacity={0.7 * outro}
              strokeWidth={(WIRE_ROUTE_WIDTH + 6) * thick}
            />
          )}
          {splits.map((s, k) => {
            const to = Math.min(s.lastPoint, reach);
            const u = stepIn(k);
            if (to <= s.firstPoint || u <= 0) return null;
            return (
              <g key={`r${k}`} opacity={u}>
                <RouteStroke
                  d={wireRoute(route, v, s.firstPoint, to)}
                  color={colors[k]}
                  width={WIRE_ROUTE_WIDTH * thick}
                />
              </g>
            );
          })}
          {/* Each done split's flag: a post up from its middle, the km badge and pace on top, smaller when far. */}
          <g opacity={ground}>
            {flagMarks.map(({ k, f, foot, top, since }) => {
              const [fx, fy] = wireScreen(v, foot);
              const [tx, ty] = wireScreen(v, top);
              const s = wireFlagScale(v, top);
              const size = f.tag.size * s;
              const tagIn = interpolate(since, [LEADER_FRAMES * 0.6, LEADER_FRAMES + 6], [0, 1], {
                extrapolateLeft: 'clamp',
                extrapolateRight: 'clamp',
              });
              return (
                <g key={`f${k}`}>
                  <path d={`M${fx} ${fy}L${tx} ${ty}`} {...stroke} stroke={colors[k]} strokeWidth={2.5 * s} />
                  <circle cx={fx} cy={fy} r={5} fill={colors[k]} />
                  {tagIn > 0 && (
                    <g opacity={tagIn}>
                      <PaceTag
                        x={tx}
                        y={ty - size / 2}
                        size={size}
                        color={colors[k]}
                        km={splits[k].label.replace(/^(KM|LAP) /, '')}
                        pace={formatPace(kind, splits[k].speed)}
                        side={f.side}
                        gap={FLAG_TEXT_GAP * s}
                        halo
                      />
                    </g>
                  )}
                </g>
              );
            })}
          </g>
          {head && (
            <g>
              <circle cx={wireScreen(v, head)[0]} cy={wireScreen(v, head)[1]} r={16} fill={t.accent} opacity={0.22} />
              <circle cx={wireScreen(v, head)[0]} cy={wireScreen(v, head)[1]} r={6} fill={t.ink} />
            </g>
          )}
        </g>
      </svg>

      <Header
        activity={activity}
        map={map}
        seconds={movingAt(activity, duration * progress)}
        fade={1 - outro}
        labelIn={p.beat === 'card' ? fadeIn : 1}
        keepTitle={!!shots}
      />

      {outro < 1 && whole && (
        <SplitsChart
          splits={splits}
          kind={activity.legs[0].kind}
          colors={chartColors}
          ran={ran}
          showHr={showHr}
          opacity={(started ? 1 : 0) * (1 - outro)}
        />
      )}
      {outro < 1 && (
        <LiveStats activity={activity} splits={splits} progress={progress} opacity={(started ? 1 : 0) * (1 - outro)} />
      )}
      {outro < 1 && map.sketch && <MapCorner opacity={fadeIn * (1 - outro)} />}
      {frame >= totalsStart && (
        <Totals
          activity={activity}
          splits={splits}
          colors={whole ? chartColors : colors}
          showHr={showHr}
          beat={p.beat}
          frame={frame - totalsStart}
        />
      )}
    </AbsoluteFill>
  );
}

/** A group's letter beside where it was run, joined to the route by a short line. */
function GroupMark({
  piece,
  group,
  color,
  since,
}: {
  piece: GroupPiece;
  group: LapGroup;
  color: string;
  since: number;
}) {
  const t = useTheme();
  const [ax, ay] = piece.anchor;
  const [bx, by] = piece.badge;
  const len = Math.hypot(bx - ax, by - ay);
  // The line stops at the badge's edge.
  const reach = len > GROUP_BADGE_R ? (len - GROUP_BADGE_R) / len : 0;
  const line = partialPolyline(
    [
      [ax, ay],
      [ax + (bx - ax) * reach, ay + (by - ay) * reach],
    ],
    Easing.out(Easing.cubic)(Math.min(1, since / LEADER_FRAMES)),
  );
  const badgeIn = interpolate(since, [LEADER_FRAMES * 0.5, LEADER_FRAMES + 4], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  return (
    <g>
      <circle cx={ax} cy={ay} r={7} fill={color} stroke={casing(t)} strokeWidth={3} />
      <path d={line} fill="none" stroke={color} strokeWidth={4} strokeLinecap="round" />
      <g opacity={badgeIn}>
        <circle cx={bx} cy={by} r={GROUP_BADGE_R} fill={color} stroke={casing(t)} strokeWidth={4} />
        <text
          x={bx}
          y={by + GROUP_BADGE_R * 0.38}
          textAnchor="middle"
          {...svgDisplay(t, 'heavy', GROUP_BADGE_R * 1.1)}
          fill={onColor(color)}
        >
          {groupLetter(group.group)}
        </text>
      </g>
    </g>
  );
}

/** One row per group: its letter, "4 × 400 m", the average pace and heart rate (or power) of its reps. */
function GroupRows({
  groups,
  colors,
  kind,
  showHr,
  top,
  height,
  rowStyle,
}: {
  groups: LapGroup[];
  colors: string[];
  kind: Activity['legs'][number]['kind'];
  showHr: boolean;
  top: number;
  height: number;
  rowStyle: (k: number) => React.CSSProperties;
}) {
  const t = useTheme();
  const hrColor = useHrColor();
  const row = Math.min(80, height / Math.max(1, groups.length));
  const size = row * 0.62;
  const r = row * 0.4;
  return (
    <div style={{ position: 'absolute', left: SIDE, right: SIDE, top, display: 'flex', flexDirection: 'column' }}>
      {groups.map((g, k) => {
        const pace = formatPace(kind, g.speed);
        const hr = showHr ? g.avgHr : null;
        return (
          <div
            key={g.group}
            style={{ ...rowStyle(k), height: row, display: 'flex', alignItems: 'center', gap: row * 0.3 }}
          >
            <svg width={r * 2} height={r * 2} style={{ flex: 'none' }}>
              <circle cx={r} cy={r} r={r} fill={colors[k]} />
              <text
                x={r}
                y={r * 1.38}
                textAnchor="middle"
                {...svgDisplay(t, 'heavy', r * 1.1)}
                fill={onColor(colors[k])}
              >
                {groupLetter(g.group)}
              </text>
            </svg>
            <span style={{ ...display(t, 'bold', size), flex: 1, whiteSpace: 'nowrap' }}>
              {formatReps(kind, g.laps.length, g.distance, g.seconds)}
            </span>
            <span style={{ ...display(t, 'bold', size), whiteSpace: 'nowrap' }}>
              {pace.value}
              <span style={{ ...display(t, 'medium', size * 0.5), color: dim(t, 0.6), marginLeft: 6 }}>
                {pace.unit}
              </span>
            </span>
            {hr !== null ? (
              <span
                style={{ ...display(t, 'bold', size), color: hrColor(hr), minWidth: size * 2.6, textAlign: 'right' }}
              >
                {hr}
                <span style={{ ...display(t, 'medium', size * 0.5), color: dim(t, 0.6), marginLeft: 6 }}>bpm</span>
              </span>
            ) : g.avgWatts !== null ? (
              <span style={{ ...display(t, 'bold', size), minWidth: size * 2.6, textAlign: 'right' }}>
                {g.avgWatts}
                <span style={{ ...display(t, 'medium', size * 0.5), color: dim(t, 0.6), marginLeft: 6 }}>W</span>
              </span>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

/** The whole session's time, then each group's averages, under the finished map. */
function WorkoutTotals({
  activity,
  groups,
  colors,
  showHr,
  beat,
  frame,
}: {
  activity: Activity;
  groups: LapGroup[];
  colors: string[];
  showHr: boolean;
  beat: Beat;
  frame: number;
}) {
  const t = useTheme();
  const { countUp, appear } = useCardEntrances(frame, beat);
  return (
    <AbsoluteFill>
      <div style={{ position: 'absolute', left: SIDE, right: SIDE, top: 1010 }}>
        <div style={{ ...appear(10), ...smallCaps(t), fontSize: 28 }}>MOVING TIME</div>
        <div style={{ ...appear(10), ...display(t, 'heavy', 168, 172) }}>
          {formatClock(activity.moving * countUp(10), activity.moving >= 3600)}
        </div>
      </div>
      <GroupRows
        groups={groups}
        colors={colors}
        kind={activity.legs[0].kind}
        showHr={showHr}
        top={1240}
        height={TOTALS_ROWS_HEIGHT}
        rowStyle={(k) => appear(16 + k * 4)}
      />
      <MapCredit style={appear(40)} />
      <SourceCredits activity={activity} bottom={300} />
    </AbsoluteFill>
  );
}

/** Crediting the map data and the tile schema, as the OpenStreetMap (ODbL) and OpenMapTiles (CC-BY) licences require. */
function MapCredit({ style }: { style: React.CSSProperties }) {
  const t = useTheme();
  return (
    <div
      style={{
        ...style,
        position: 'absolute',
        left: SIDE,
        right: SIDE,
        bottom: 370,
        textAlign: 'center',
        fontSize: 22,
        color: dim(t, 0.45),
      }}
    >
      © OpenMapTiles · Map data © OpenStreetMap contributors
    </div>
  );
}

/**
 * While the map fills the screen, OpenStreetMap asks for a credit in its corner; the closing card's
 * `MapCredit` takes over as this fades.
 */
function MapCorner({ opacity }: { opacity: number }) {
  const t = useTheme();
  return (
    <div style={{ position: 'absolute', right: SIDE, bottom: 300, opacity, fontSize: 20, color: dim(t, 0.4) }}>
      © OpenStreetMap
    </div>
  );
}

/** A thin line from the piece out to its column, ending in the km badge and the split's pace with its unit. */
function CalloutMark({
  piece,
  split,
  kind,
  color,
  size,
  since,
}: {
  piece: Piece;
  split: Split;
  kind: Activity['legs'][number]['kind'];
  color: string;
  size: number;
  since: number;
}) {
  const c = piece.callout!;
  const left = c.side === 'left';
  const r = size * 0.5;
  const bx = left ? LEFT_BADGE_X : RIGHT_BADGE_X;
  const elbow = left ? bx + r + 28 : bx - r - 28;
  const edge = left ? bx + r : bx - r;
  const line = partialPolyline(
    [c.anchor, [elbow, c.y], [edge, c.y]],
    Easing.out(Easing.cubic)(Math.min(1, since / LEADER_FRAMES)),
  );
  const labelIn = interpolate(since, [LEADER_FRAMES * 0.6, LEADER_FRAMES + 6], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  return (
    <g>
      <circle cx={c.anchor[0]} cy={c.anchor[1]} r={5} fill={color} />
      <path
        d={line}
        fill="none"
        stroke={color}
        strokeWidth={3}
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity={0.9}
      />
      <g opacity={labelIn} transform={`translate(${(1 - labelIn) * (left ? 16 : -16)} 0)`}>
        <PaceTag
          x={bx}
          y={c.y}
          size={size}
          color={color}
          km={split.label.replace(/^(KM|LAP) /, '')}
          pace={formatPace(kind, split.speed)}
          side={c.side}
        />
      </g>
    </g>
  );
}

/** A split's km badge centred at (x, y), its pace and unit beside it to `side`; `size` is the badge's diameter and the pace's size. */
function PaceTag({
  x,
  y,
  size,
  color,
  km,
  pace,
  side,
  gap = FLAG_TEXT_GAP,
  halo = false,
}: {
  x: number;
  y: number;
  size: number;
  color: string;
  km: string;
  pace: Pace;
  side: 'left' | 'right';
  gap?: number;
  /** Outline the pace in the background colour, so it reads over the lines under it. */
  halo?: boolean;
}) {
  const t = useTheme();
  const r = size * 0.5;
  const left = side === 'left';
  const pacePos = {
    x: left ? x - r - gap : x + r + gap,
    y: y + size * 0.36,
    textAnchor: left ? 'end' : 'start',
  } as const;
  return (
    <>
      {halo && (
        <text
          {...pacePos}
          {...svgDisplay(t, 'bold', size)}
          fill={t.bg}
          stroke={t.bg}
          strokeWidth={size * 0.2}
          strokeLinejoin="round"
        >
          {pace.value}
          <tspan dx={size * 0.12} {...svgDisplay(t, 'medium', size * 0.5)}>
            {pace.unit}
          </tspan>
        </text>
      )}
      <circle cx={x} cy={y} r={r} fill={color} />
      <text
        x={x}
        y={y + r * (km.length > 2 ? 0.28 : 0.36)}
        textAnchor="middle"
        {...svgDisplay(t, 'heavy', km.length > 2 ? r * 0.8 : r * 1.05)}
        fill={onColor(color)}
      >
        {km}
      </text>
      <text {...pacePos} {...svgDisplay(t, 'bold', size)} fill={t.ink}>
        {pace.value}
        <tspan dx={size * 0.12} {...svgDisplay(t, 'medium', size * 0.5)} fill={dim(t, 0.6)}>
          {pace.unit}
        </tspan>
      </text>
    </>
  );
}

function Header({
  activity,
  map,
  seconds,
  fade,
  labelIn,
  keepTitle = false,
}: {
  activity: Activity;
  map: StoryMap;
  seconds: number;
  /** The big title and clock's opacity; they leave as the totals card arrives. */
  fade: number;
  labelIn: number;
  /** Keep the big title over a photo ending; only the clock leaves. */
  keepTitle?: boolean;
}) {
  const t = useTheme();
  const title = activityTitle(activity);
  const date = new Date(activity.startTime).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  return (
    <>
      <div
        style={{
          ...smallCaps(t),
          fontSize: 28,
          letterSpacing: '0.18em',
          position: 'absolute',
          left: SIDE,
          right: SIDE,
          top: 210,
          display: 'flex',
          justifyContent: 'space-between',
          opacity: labelIn,
        }}
      >
        <span>{[title, map.areaName].filter(Boolean).join(' · ')}</span>
        <span>{date}</span>
      </div>
      <div
        style={{
          position: 'absolute',
          left: SIDE,
          right: SIDE,
          top: 262,
          display: 'flex',
          alignItems: 'baseline',
          justifyContent: 'space-between',
          opacity: keepTitle ? labelIn : fade,
        }}
      >
        <span style={display(t, 'heavy', 112, 120)}>{title}</span>
        <span style={{ ...display(t, 'bold', 132, 120), opacity: keepTitle ? fade : undefined }}>
          {formatClock(seconds, activity.moving >= 3600)}
        </span>
      </div>
      <CreditRow
        activity={activity}
        style={{ position: 'absolute', left: SIDE, right: SIDE, top: 392 }}
        weatherStyle={{ opacity: labelIn }}
      />
    </>
  );
}

/** Distance counting up and the average pace, under the artwork while it comes together. */
function LiveStats({
  activity,
  splits,
  progress,
  opacity,
}: {
  activity: Activity;
  splits: Split[];
  progress: number;
  opacity: number;
}) {
  const distance = splits[splits.length - 1].distEnd - splits[0].distStart;
  const duration = activity.moving;
  const dist = formatDistance(distance * progress);
  const kind = activity.legs[0].kind;
  const pace = formatPace(kind, duration > 0 ? distance / duration : 0);
  return (
    <div
      style={{
        position: 'absolute',
        left: SIDE,
        right: SIDE,
        top: LIVE_TOP,
        display: 'flex',
        justifyContent: 'space-between',
        opacity,
      }}
    >
      <Live label="DISTANCE" value={dist.value} unit={dist.unit} />
      <Live label={kind === 'bike' ? 'AVG SPEED' : 'AVG PACE'} value={pace.value} unit={pace.unit} align="right" />
    </div>
  );
}

function Live({ label, value, unit, align }: { label: string; value: string; unit: string; align?: 'right' }) {
  const t = useTheme();
  return (
    <div style={{ textAlign: align ?? 'left' }}>
      <div style={smallCaps(t)}>{label}</div>
      <div style={display(t, 'bold', 72, 84)}>
        {value}
        <span style={{ ...display(t, 'medium', 32), color: dim(t, 0.6), marginLeft: 8 }}>{unit}</span>
      </div>
    </div>
  );
}

export function Totals({
  activity,
  splits,
  colors,
  showHr,
  beat,
  frame,
}: {
  activity: Activity;
  splits: Split[];
  colors: string[];
  showHr: boolean;
  beat: Beat;
  frame: number;
}) {
  const t = useTheme();
  const elev = useMemo(() => elevationProfile(activity.points), [activity]);
  const { countUp, appear } = useCardEntrances(frame, beat);
  const kind = activity.legs[0].kind;
  // Time and pace leave the pauses out, as Strava and the watch count them.
  const duration = activity.moving;
  const distance = splits[splits.length - 1].distEnd - splits[0].distStart;
  const dist = formatDistance(distance * countUp(16));
  const avg = formatPace(kind, duration > 0 ? distance / duration : 0);
  const gain = elev.has ? elev.gain[splits[splits.length - 1].lastPoint - 1] - elev.gain[splits[0].firstPoint] : null;
  const fastest = splits.reduce((best, s, k) => (!s.rest && s.speed > splits[best].speed ? k : best), 0);
  const fastestPace = formatPace(kind, splits[fastest].speed);
  const hr = showHr ? activity.avgHr : null;
  const hrColor = useHrColor();

  return (
    <AbsoluteFill>
      <div style={{ position: 'absolute', left: SIDE, right: SIDE, top: 1010 }}>
        <div style={{ ...appear(10), ...smallCaps(t), fontSize: 28 }}>MOVING TIME</div>
        <div style={{ ...appear(10), ...display(t, 'heavy', 168, 172) }}>
          {formatClock(duration * countUp(10), duration >= 3600)}
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 40, marginTop: 8 }}>
          <Stat label="DISTANCE" value={dist.value} unit={dist.unit} style={appear(16)} />
          <Stat
            label={kind === 'bike' ? 'AVG SPEED' : 'AVG PACE'}
            value={avg.value}
            unit={avg.unit}
            style={appear(18)}
          />
          {hr !== null ? (
            <Stat
              label="AVG HR"
              value={String(Math.round(hr * countUp(20)))}
              unit="bpm"
              color={hrColor(hr)}
              style={appear(20)}
            />
          ) : gain !== null ? (
            <Stat label="ELEVATION" value={String(Math.round(gain * countUp(20)))} unit="m" style={appear(20)} />
          ) : null}
        </div>
        <div style={{ ...appear(26), ...smallCaps(t), marginTop: 28 }}>
          FASTEST <span style={{ color: colors[fastest] }}>{splits[fastest].label}</span> · {fastestPace.value}{' '}
          {fastestPace.unit}
        </div>
      </div>
      <MapCredit style={appear(40)} />
      <SourceCredits activity={activity} bottom={300} />
    </AbsoluteFill>
  );
}
