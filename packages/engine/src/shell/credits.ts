// The credits every story carries, and the scene wrapper that keeps them out of a story's hands.
//
// - The device credit ("GARMIN FORERUNNER 965", ui.tsx DeviceCredit): under the title on every frame of a
//   Garmin-recorded Strava activity (Garmin's API brand guidelines, Strava Policy 4.4).
// - The source credits ("Made with endou · Powered by Strava", ui.tsx SourceCredits, plus Open-Meteo's when the
//   weather shows): on the closing card, at one size, never animated (Strava's brand guidelines, CC BY 4.0).
//
// A story never draws either. Each frame it says where the device credit's row is (`credit.top`) and whether
// the closing card is up (`closing`); `storyScene` then adds both texts last in the draw list, fully opaque
// and untransformed, so no effect, cover or template can fade, move or paint over them.
//
// - The map credit ("Map data from OpenStreetMap · © OpenMapTiles", SplitsStory's end title): on the closing card
//   of every story that draws the street map, as the OpenStreetMap (ODbL) and OpenMapTiles (CC-BY) licences
//   require. It comes in with the card (the frame's `mapCreditPose`), and is fully in on the closing frame.
//
// The weather (ui.tsx WeatherBadge) shares the credit's row (ui.tsx CreditRow) but may animate, so the story
// draws it, from the layout `creditRow()` works out once.

import { garminCredit, type Activity } from '@endou/core/model';
import { FPS, HEIGHT, WIDTH } from '@endou/core/story/timeline';
import { weatherText } from '@endou/core/weather';
import { WEATHER_ICONS, weatherIcon } from '@endou/core/weatherIcons';
import type { Node, Scene, Text } from '../drawlist';
import { pathAbs } from '../pathAbs';
import { BOX_MARGIN, face, measure, textBox } from '../text';
import { entrance, type Pose } from './entrance';
import { baseline, LEFT, LINE, RIGHT, valueLine } from './css';
import type { Kit } from './kit';
import { upper } from './type';

/** The credit's small caps: the body's strong weight at 24 px, tracked 0.12 em, ink at 65%. */
const CREDIT_SIZE = 24;
const CREDIT_TRACKING = 0.12;
/** Line box of one credit line (24 px at the body's line height 1.5). */
export const CREDIT_LINE = CREDIT_SIZE * LINE;
/** ui.tsx CreditRow: 24 px between the credit and the weather, 4 px between the lines when it wraps. */
const COLUMN_GAP = 24;
const ROW_GAP = 4;
/** ui.tsx WeatherBadge: a 40 px icon with -3 px margins above and below, 12 px gaps. */
const ICON = 40;
const ICON_MARGIN = -3;
const BADGE_GAP = 12;
/** SourceCredits sits this far from the bottom edge in every story. */
const SOURCE_BOTTOM = 300;
const SOURCE_LINE = 36;

/** "GARMIN FORERUNNER 965", or null when Garmin did not record the activity. */
export const deviceCreditText = (activity: Activity) => {
  const credit = garminCredit(activity.source);
  return credit ? upper(credit) : null;
};

/** Where the device credit's line box starts this frame; LEFT and RIGHT unless the story's column is narrower. */
export type CreditSlot = { top: number; left?: number; right?: number };

/** The device credit as text, in its line box from `slot.top`. */
export function deviceCredit(kit: Kit, activity: Activity, slot: CreditSlot): Text | null {
  const text = deviceCreditText(activity);
  if (!text) return null;
  const faceId = kit.body('strong');
  return textBox(text, {
    face: faceId,
    size: CREDIT_SIZE,
    tracking: CREDIT_TRACKING,
    fill: kit.dim(0.65),
    left: slot.left ?? LEFT,
    right: slot.right ?? RIGHT,
    y: slot.top + baseline(faceId, CREDIT_SIZE),
  });
}

/** The closing card's credit line: "Made with endou · Powered by Strava", and Open-Meteo's when the weather shows. */
export function sourceCreditsText(kit: Kit, activity: Activity): string {
  return [
    'Made with endou',
    activity.source.from === 'strava' ? 'Powered by Strava' : null,
    kit.weather?.credit ?? null,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** The source credits, centred `SOURCE_BOTTOM` px above the bottom edge in the body face (ui.tsx SourceCredits). */
export function sourceCredits(kit: Kit, activity: Activity): Text {
  const faceId = kit.body('regular');
  const top = HEIGHT - SOURCE_BOTTOM - SOURCE_LINE;
  return textBox(sourceCreditsText(kit, activity), {
    face: faceId,
    size: 24,
    fill: kit.soft,
    left: LEFT,
    right: RIGHT,
    y: top + baseline(faceId, 24, SOURCE_LINE),
    align: 'center',
  });
}

/** The map credit's two lines (SplitsStory's end title): its bottom edge sits this far above the frame's. */
const MAP_CREDIT_BOTTOM = 380;
const MAP_CREDIT_LINE = 40;
export const MAP_CREDIT = [
  'Map data from OpenStreetMap · © OpenMapTiles',
  'openstreetmap.org/copyright · openmaptiles.org',
];

/**
 * The map credit: two centred lines in the body face, 26 px and then 22 px on 40 px lines, ending 380 px above
 * the bottom edge (SplitsStory's end title). The second line's smaller span sits lower in its line, which makes
 * that line a little taller than 40 px. Returns the texts and the block's top (its entrance origin).
 */
export function mapCredits(kit: Kit): { nodes: Text[]; top: number; height: number } {
  const faceId = kit.body('regular');
  const second = valueLine(faceId, 26, faceId, 22, MAP_CREDIT_LINE);
  const height = MAP_CREDIT_LINE + second.height;
  const top = HEIGHT - MAP_CREDIT_BOTTOM - height;
  const line = (text: string, size: number, fill: string, y: number) =>
    textBox(text, { face: faceId, size, fill, left: LEFT, right: RIGHT, y, align: 'center' });
  return {
    nodes: [
      line(MAP_CREDIT[0], 26, kit.dim(0.6), top + baseline(faceId, 26, MAP_CREDIT_LINE)),
      line(MAP_CREDIT[1], 22, kit.dim(0.45), top + MAP_CREDIT_LINE + second.baseline),
    ],
    top,
    height,
  };
}

const ICONS = new Map<string, string>();
const iconPath = (name: keyof typeof WEATHER_ICONS) => {
  let d = ICONS.get(name);
  if (!d) ICONS.set(name, (d = pathAbs(WEATHER_ICONS[name])));
  return d;
};

/**
 * The credit row's layout (ui.tsx CreditRow), worked out once per story: the device credit on the left and,
 * when the story has weather, the weather on the right, dropping to a line of its own rather than crowd the
 * credit. `height` is the row's height; `draw(top, pose)` returns the weather badge (the story's part, which
 * may come in with `pose`) and the slot to hand back as the frame's `credit`.
 */
export function creditRow(kit: Kit, activity: Activity, { left = LEFT, right = RIGHT } = {}) {
  const text = deviceCreditText(activity);
  const w = kit.weather;
  const capsFace = kit.body('strong');
  const creditW = text ? measure(face(capsFace), text, CREDIT_SIZE, CREDIT_TRACKING) : 0;
  if (!w) {
    return {
      height: text ? CREDIT_LINE : 0,
      draw: (top: number, _pose?: Pose) => ({ nodes: [] as Node[], credit: { top, left, right } as CreditSlot }),
    };
  }
  const wt = weatherText(w);
  const wind = `· ${wt.wind}`;
  const tempW = measure(face(capsFace), wt.temp, CREDIT_SIZE, CREDIT_TRACKING);
  const windW = measure(face(capsFace), wind, CREDIT_SIZE, CREDIT_TRACKING);
  const badgeW = ICON + BADGE_GAP + tempW + BADGE_GAP + windW;
  // CSS flex-wrap: both on one line when they fit side by side, else the weather wraps under the credit.
  const wraps = text !== null && creditW + COLUMN_GAP + badgeW > right - left;
  const height = wraps ? CREDIT_LINE * 2 + ROW_GAP : CREDIT_LINE;
  const icon = iconPath(weatherIcon(w));
  const base = baseline(capsFace, CREDIT_SIZE);
  // The icon's box (40 px less its margins) is centred in the 36 px line, so the icon itself sits 2 px higher.
  const iconTop = (CREDIT_LINE - (ICON + 2 * ICON_MARGIN)) / 2 + ICON_MARGIN;

  return {
    height,
    draw(top: number, pose?: Pose) {
      const y = top + (wraps ? CREDIT_LINE + ROW_GAP : 0);
      const x = right - badgeW;
      const tempX = x + ICON + BADGE_GAP;
      const caps = (s: string, l: number, wd: number, fill: string) =>
        textBox(s, {
          face: capsFace,
          size: CREDIT_SIZE,
          tracking: CREDIT_TRACKING,
          fill,
          left: l,
          // The span's own width, plus the share text.ts keeps free so the line is never cut.
          right: l + wd / (1 - BOX_MARGIN) + 1,
          y: y + base,
        });
      const badge: Node[] = [
        {
          type: 'group',
          x,
          y: y + iconTop,
          scale: ICON / 256,
          children: [{ type: 'path', d: icon, fill: kit.t.ink }],
        },
        caps(wt.temp, tempX, tempW, kit.t.ink),
        caps(wind, tempX + tempW + BADGE_GAP, windW, kit.dim(0.65)),
      ];
      const nodes = pose ? [entrance(pose, badge, { left: x, top: y, height: CREDIT_LINE })] : badge;
      return { nodes, credit: { top, left, right: text && !wraps ? x - COLUMN_GAP : right } as CreditSlot };
    },
  };
}

export type CreditRowLayout = ReturnType<typeof creditRow>;

/** One frame of a story, before the shell adds the credits. */
export type StoryFrame = {
  nodes: Node[];
  /** Where the device credit's row is on this frame. Required: the credit is on every frame. */
  credit: CreditSlot;
  /** The closing card is up, so the source credits show. */
  closing: boolean;
  /** How the map credit comes in with the card (a story with `mapCredit`); fully in when left out. */
  mapCreditPose?: Pose;
};

const STILL: Pose = { opacity: 1, x: 0, y: 0, scale: 1, scaleY: 1, rotate: 0 };

/**
 * A story as the engine plays it: the story's own frame function, with the credits added last on every
 * frame. Use this for every story; a Scene built any other way has no credits.
 */
export function storyScene(
  kit: Kit,
  activity: Activity,
  {
    frames,
    frame,
    faces = kit.faces,
    images,
    mapCredit = false,
  }: {
    frames: number;
    frame: (f: number) => StoryFrame;
    faces?: string[];
    /** The scene's images (Scene.images), e.g. the street map. */
    images?: Scene['images'];
    /** The story draws the street map: its closing card carries the map credit. */
    mapCredit?: boolean;
  },
): Scene & { storyFrame: (f: number) => StoryFrame; mapCredit: boolean } {
  const map = mapCredit ? mapCredits(kit) : null;
  return {
    width: WIDTH,
    height: HEIGHT,
    fps: FPS,
    frames,
    faces,
    images,
    mapCredit,
    storyFrame: frame,
    sceneAt(f) {
      const out = frame(f);
      const nodes = out.nodes.slice();
      if (map && out.closing)
        nodes.push(entrance(out.mapCreditPose ?? STILL, map.nodes, { left: LEFT, top: map.top, height: map.height }));
      const credit = deviceCredit(kit, activity, out.credit);
      if (credit) nodes.push(credit);
      if (out.closing) nodes.push(sourceCredits(kit, activity));
      return nodes;
    },
  };
}
