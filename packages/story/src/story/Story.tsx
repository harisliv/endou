// One story, whichever composition draws it: the lap views, the street-map splits, or the route pieces.
// The app previews it with StoryPreview and exports it with exportStory.

import { Player, Thumbnail, type PlayerRef } from '@remotion/player';
import { isPrism } from '@endou/core/story/select';
import type { Activity } from '@endou/core/model';
import type { SplitBy } from '@endou/core/splits';
import type { LapScene } from '@endou/core/story/lapTimeline';
import { isWorkout, mainSpan } from '@endou/core/laps';
import { PIECES_ROUTE_BOX, WHOLE_ROUTE_BOX, WORKOUT_ROUTE_BOX } from '@endou/core/story/piecesLayout';
import type { StoryEffects } from '@endou/core/story/effects';
import type { MapNames } from '@endou/core/story/mapNames';
import type { StoryPhoto } from '@endou/core/story/photos';
import { mapColors, type Theme } from '@endou/core/story/themes';
import type { Weather } from '@endou/core/weather';
import { endFrame, FPS, HEIGHT, pacing, WIDTH, type StoryLength } from '@endou/core/story/timeline';
import { renderStory, renderStoryStill, toMp4File, toPngFile } from '../export/exportVideo';
import { buildStoryMap, type AreaLevel, type StoryMap } from '../map/buildMap';
import { LapStory, type LapStoryProps } from './LapStory';
import { PiecesStory, piecesTotalsStart, wireMapCover, type PiecesStoryProps, type RouteDraw } from './PiecesStory';
import { SPLITS_LABEL_BOX, SPLITS_ROUTE_BOX, SplitsStory, type SplitsStoryProps } from './SplitsStory';

export type Story =
  | { kind: 'laps'; props: LapStoryProps }
  | { kind: 'splits'; props: SplitsStoryProps }
  | { kind: 'pieces'; props: PiecesStoryProps };

/** What Export makes: the video, or a still of its closing card. */
export type Format = 'video' | 'image';

export type StoryOptions = {
  theme: Theme;
  length: StoryLength;
  showHr: boolean;
  maxHr: number;
  /** How laps land and the totals card builds; the defaults when left out. */
  effects?: StoryEffects;
  /** The weather during the activity; only outdoor stories get it. */
  weather?: Weather | null;
  /** Which names the wireframe's map shows; the defaults when left out. */
  mapNames?: MapNames;
  /** Pictures the story ends on; none when left out. */
  photos?: StoryPhoto[];
};

export function lapStory(activity: Activity, scene: LapScene, poolLength: number, o: StoryOptions): Story {
  return { kind: 'laps', props: { activity, scene, poolLength, ...o } };
}

/** A route story for a single leg or the full Prism triathlon. */
export function routeStory(
  activity: Activity,
  map: StoryMap,
  splitBy: SplitBy,
  o: StoryOptions,
  draw: RouteDraw = 'splits',
): Story {
  const props = { activity, map, splitBy, ...o };
  return o.theme.layout === 'map' ? { kind: 'splits', props } : { kind: 'pieces', props: { ...props, draw } };
}

/** Pieces fade the map out around the route so it floats on the theme's background. */
const PIECES_MAP_FEATHER = 190;

/** A pieces story of a workout's laps: its groups land on the map, with their averages underneath. */
export const workoutStory = (activity: Activity, theme: Theme, splitBy: SplitBy, draw: RouteDraw = 'splits') =>
  theme.layout === 'pieces' && draw === 'splits' && splitBy === 'laps' && isWorkout(activity);

/**
 * Flat themes draw a street map in natural colours. Prism Atlas gets a separate street network for each leg.
 * Wireframe themes draw no basemap: they take the streets and water around the route as thin lines instead.
 * A workout's map fits its main laps, wider, so a warm-up jog to the track doesn't shrink the track.
 * A route drawn whole fits above its splits chart.
 */
export function buildRouteMap(
  activity: Activity,
  theme: Theme,
  {
    areaLevel,
    trimMeters,
    splitBy,
    draw = 'splits',
  }: { areaLevel: AreaLevel; trimMeters: number; splitBy: SplitBy; draw?: RouteDraw },
): Promise<StoryMap> {
  const pieces = theme.layout !== 'map';
  const wire = theme.layout === 'wire';
  const prism = isPrism(theme.layout);
  const workout = workoutStory(activity, theme, splitBy, draw);
  // Both 3D styles refit the route themselves. The wide box gives the projection more pixels.
  const box = workout || wire || prism ? WORKOUT_ROUTE_BOX : draw === 'whole' ? WHOLE_ROUTE_BOX : PIECES_ROUTE_BOX;
  return buildStoryMap(activity, {
    width: WIDTH,
    height: HEIGHT,
    routeBox: pieces ? box : SPLITS_ROUTE_BOX,
    labelBox: SPLITS_LABEL_BOX,
    areaLevel,
    trimMeters,
    fit: workout ? (mainSpan(activity) ?? undefined) : undefined,
    basemap: !wire && !prism,
    atlas: theme.layout === 'atlas',
    sketch: wire ? { cover: (xs, ys) => wireMapCover(activity, xs, ys, draw) } : undefined,
    colors: mapColors(theme),
    fade: pieces && !wire && !prism ? { box, feather: PIECES_MAP_FEATHER } : undefined,
  });
}

/** The key that decides whether a theme change needs a new map: its layout and its map colours. */
export const mapKey = (theme: Theme) =>
  isPrism(theme.layout) ? theme.layout : `${theme.layout}:${JSON.stringify(mapColors(theme))}`;

/** Frame the story's totals card arrives, where a change of totals effect shows first. */
export const totalsFrame = (story: Story) =>
  story.kind === 'pieces' ? piecesTotalsStart(story.props) : Math.max(0, pacing(story.props.length).outroEnd);

/** Renders the story as an MP4 (video) or its closing card as a PNG (image). */
export async function exportStory(
  story: Story,
  format: Format,
  fileName: string,
  onProgress: (p: number) => void,
  signal?: AbortSignal,
): Promise<File> {
  const { length } = story.props;
  if (format === 'image') {
    const end = endFrame(length);
    const blob =
      story.kind === 'splits'
        ? await renderStoryStill(SplitsStory, story.props, end, signal)
        : story.kind === 'pieces'
          ? await renderStoryStill(PiecesStory, story.props, end, signal)
          : await renderStoryStill(LapStory, story.props, end, signal);
    return toPngFile(blob, `${fileName}.png`);
  }
  const frames = pacing(length).durationFrames;
  const blob =
    story.kind === 'splits'
      ? await renderStory(SplitsStory, story.props, frames, onProgress, signal)
      : story.kind === 'pieces'
        ? await renderStory(PiecesStory, story.props, frames, onProgress, signal)
        : await renderStory(LapStory, story.props, frames, onProgress, signal);
  return toMp4File(blob, `${fileName}.mp4`);
}

/** One frame as a PNG blob. */
export function renderFrame(story: Story, frame: number, signal?: AbortSignal): Promise<Blob> {
  if (story.kind === 'splits') return renderStoryStill(SplitsStory, story.props, frame, signal);
  if (story.kind === 'pieces') return renderStoryStill(PiecesStory, story.props, frame, signal);
  return renderStoryStill(LapStory, story.props, frame, signal);
}

const playerProps = {
  fps: FPS,
  compositionWidth: WIDTH,
  compositionHeight: HEIGHT,
  style: { width: '100%', height: '100%' },
  controls: false,
  clickToPlay: true,
  loop: true,
  autoPlay: true,
  acknowledgeRemotionLicense: true,
} as const;

const stillProps = {
  fps: FPS,
  compositionWidth: WIDTH,
  compositionHeight: HEIGHT,
  style: { width: '100%', height: '100%' },
} as const;

/** The playing story, or for the image format just its closing card (or `frame` when given). */
export function StoryPreview({
  story,
  format,
  frame,
  onRef,
}: {
  story: Story;
  format: Format;
  frame?: number;
  onRef?: (p: PlayerRef | null) => void;
}) {
  const { length } = story.props;
  const durationInFrames = pacing(length).durationFrames;
  if (format === 'image' || frame !== undefined) {
    const still = { ...stillProps, durationInFrames, frameToDisplay: frame ?? endFrame(length) };
    if (story.kind === 'splits') return <Thumbnail component={SplitsStory} inputProps={story.props} {...still} />;
    if (story.kind === 'pieces') return <Thumbnail component={PiecesStory} inputProps={story.props} {...still} />;
    return <Thumbnail component={LapStory} inputProps={story.props} {...still} />;
  }
  // A new length starts the story again from the top.
  const player = { ...playerProps, durationInFrames };
  if (story.kind === 'splits')
    return <Player key={length} ref={onRef} component={SplitsStory} inputProps={story.props} {...player} />;
  if (story.kind === 'pieces')
    return <Player key={length} ref={onRef} component={PiecesStory} inputProps={story.props} {...player} />;
  return <Player key={length} ref={onRef} component={LapStory} inputProps={story.props} {...player} />;
}
