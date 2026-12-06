// The photo ending: the athlete's pictures full frame behind the totals, under a scrim in the theme's own
// background colour. Render-safe: sized and placed by hand (no object-fit or object-position).

import { AbsoluteFill, Img, useCurrentFrame } from 'remotion';
import { photoLooks, type StoryPhoto } from '@endou/core/story/photos';
import { alpha, isLight } from '@endou/core/story/themes';
import { HEIGHT, pacing, WIDTH, type StoryLength } from '@endou/core/story/timeline';
import { SIDE, useTheme } from './ui';

/** Where a route goes once the photo is in: the top-right corner, under the credits and over the totals. */
export const PHOTO_ART_BOX = { x: 690, y: 500, w: WIDTH - SIDE - 690, h: 290 };

/** The scrim's strength at heights down the frame: dark behind the title and the totals, clear between them. */
export type Scrim = [y: number, strength: number][];
export const CARD_SCRIM: Scrim = [
  [0, 0.74],
  [430, 0.64],
  [540, 0.34],
  [680, 0],
  [780, 0],
  [1000, 0.7],
  [1240, 0.86],
  [HEIGHT, 0.96],
];

/**
 * The photos, sharing the ending that starts at frame `start`. Mount it early where possible: hidden photos
 * still load, and the export waits for them.
 */
export function PhotoLayer({
  photos,
  start,
  length,
  scrim = CARD_SCRIM,
}: {
  photos: StoryPhoto[];
  start: number;
  length: StoryLength;
  scrim?: Scrim;
}) {
  const frame = useCurrentFrame();
  const t = useTheme();
  const looks = photoLooks(frame, photos.length, start, pacing(length).durationFrames);
  // Paper scrims need more strength than dark ones for the small grey labels to read over a busy picture.
  const boost = isLight(t) ? 0.08 : 0;
  const stops = scrim.map(
    ([y, a]) => `${alpha(t.bg, a > 0 ? Math.min(1, a + boost) : 0)} ${Math.round((y / HEIGHT) * 1000) / 10}%`,
  );
  return (
    <AbsoluteFill style={{ opacity: looks[0].opacity, display: looks[0].opacity > 0 ? 'flex' : 'none' }}>
      {photos.map((photo, k) => {
        const cover = Math.max(WIDTH / photo.width, HEIGHT / photo.height);
        const width = photo.width * cover;
        const height = photo.height * cover;
        // Photos fully covered by a later one need no drawing.
        const shown = looks[k].opacity > 0 && !looks.slice(k + 1).some((l) => l.opacity >= 1);
        return (
          <Img
            key={photo.src}
            src={photo.src}
            style={{
              position: 'absolute',
              left: (WIDTH - width) / 2,
              top: (HEIGHT - height) / 2,
              width,
              height,
              maxWidth: 'none',
              // The first photo fades with the whole layer, scrim and all.
              opacity: k === 0 ? 1 : looks[k].opacity,
              transform: `scale(${looks[k].zoom})`,
              display: shown || (k === 0 && looks[0].opacity <= 0) ? 'block' : 'none',
            }}
          />
        );
      })}
      <AbsoluteFill style={{ backgroundImage: `linear-gradient(180deg, ${stops.join(', ')})` }} />
    </AbsoluteFill>
  );
}

/** A route's bounds in map pixels, and the move that fits it into the corner box, against its top right. */
export function cornerFit(xs: (number | null)[], ys: (number | null)[], from: number, to: number) {
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (let k = from; k < Math.min(to, xs.length); k++) {
    const x = xs[k];
    const y = ys[k];
    if (x === null || y === null) continue;
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  if (x0 > x1) return { s: 1, tx: 0, ty: 0 };
  const box = PHOTO_ART_BOX;
  const s = Math.min(1, box.w / Math.max(1, x1 - x0), box.h / Math.max(1, y1 - y0));
  return { s, tx: box.x + box.w - s * x1, ty: box.y - s * y0 };
}
