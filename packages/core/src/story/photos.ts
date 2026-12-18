// Photos at the end of a story: when each one shows, and the part of a picture the 9:16 frame keeps.
// The pictures themselves live only in the memory of the device making the video.

import { FPS, HEIGHT, WIDTH } from './timeline';

/** A picture ready to draw: an address the renderer can load, and its size in pixels. */
export type StoryPhoto = { src: string; width: number; height: number };

/** The most photos one ending plays. */
export const MAX_PHOTOS = 4;

/** Frames the first photo takes to fade in as the totals arrive; the route moves aside over the same frames. */
export const PHOTO_IN_FRAMES = 20;
const CROSSFADE_FRAMES = 15;
/** A photo arrives this much larger than the frame and settles to fit it. */
const ZOOM = 0.08;
const SETTLE_FRAMES = 5 * FPS;

const clamp = (v: number) => Math.min(1, Math.max(0, v));

/**
 * How each of `count` photos looks at `frame`, in drawing order. The ending runs from `from` (the totals
 * arriving) to `to` (the story's last frame) and the photos share it evenly, each fading in over the one
 * before. A story that opens on its totals (`from` 0) has the first photo there from the first frame.
 */
export function photoLooks(
  frame: number,
  count: number,
  from: number,
  to: number,
): { opacity: number; zoom: number }[] {
  const turn = (to - from) / Math.max(1, count);
  const settle = Math.max(1, Math.min(SETTLE_FRAMES, Math.floor(turn) - 1));
  return Array.from({ length: count }, (_, k) => {
    const start = from + Math.round(k * turn);
    const fade = k > 0 ? CROSSFADE_FRAMES : from > 0 ? PHOTO_IN_FRAMES : 0;
    const opacity = frame < start ? 0 : fade ? clamp((frame - start) / fade) : 1;
    const settled = clamp((frame - start) / settle);
    return { opacity, zoom: 1 + ZOOM * (1 - settled) ** 3 };
  });
}

/**
 * The centred 9:16 part of a picture, which is all the story ever shows of it, and the size to keep it at:
 * never more than the story's own pixels, so a phone photo doesn't cost the export its memory.
 */
export function photoCrop(width: number, height: number) {
  const sw = Math.min(width, (height * WIDTH) / HEIGHT);
  const sh = (sw * HEIGHT) / WIDTH;
  const w = Math.max(1, Math.min(WIDTH, Math.round(sw)));
  return {
    sx: (width - sw) / 2,
    sy: (height - sh) / 2,
    sw,
    sh,
    width: w,
    height: Math.round((w * HEIGHT) / WIDTH),
  };
}
