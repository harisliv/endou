// Scene images: pixels a story draws by id (drawlist.ts `SceneImage`), built once per story before frame 0.
//
//   const image = await imageFromDataUrl(map.layers[0].image);   // or sceneImage(blob, width, height)
//   scene.images = { map: image };                                 // nodes: { type: 'image', id: 'map', ... }
//
// The image keeps only the encoded file (a JPEG of the street map is a few hundred kB). The decoded pixels, an
// ImageBitmap the size of the image (1080 × 1920 × 4 bytes = 8.3 MB for the map), exist while a backend holds
// them: every backend acquires each of its scene's images when it is created and releases them when it is
// disposed, and the last release closes the bitmap. A preview and an export running together share one bitmap;
// after the export, nothing is left but the encoded file. A backend created later decodes it again.
//
// createImageBitmap(Blob) with no options is the one decode path: every supported browser has it, so there is no
// resize option, no <img> element and no fallback (plan §0).

import type { SceneImage } from './drawlist';

/** How many bitmaps are decoded right now, and their bytes, across every scene image (memory reports). */
const live = { bitmaps: 0, bytes: 0 };
export const decodedImages = () => ({ ...live });

/** A scene image from an encoded file (PNG or JPEG) of `width` × `height` pixels. */
export function sceneImage(blob: Blob, width: number, height: number): SceneImage {
  let bitmap: Promise<ImageBitmap> | null = null;
  let users = 0;
  return {
    width,
    height,
    acquire() {
      users++;
      if (!bitmap) {
        bitmap = createImageBitmap(blob).then((b) => {
          if (b.width !== width || b.height !== height) {
            b.close();
            throw new Error(`Scene image decoded at ${b.width}×${b.height}, not ${width}×${height}`);
          }
          live.bitmaps++;
          live.bytes += b.width * b.height * 4;
          return b;
        });
        // A failed decode is not kept: the next acquire tries again.
        const mine = bitmap;
        mine.catch(() => {
          if (bitmap === mine) bitmap = null;
        });
      }
      return bitmap;
    },
    release() {
      if (users === 0) return;
      users--;
      if (users > 0 || !bitmap) return;
      const done = bitmap;
      bitmap = null;
      done.then(
        (b) => {
          live.bitmaps--;
          live.bytes -= b.width * b.height * 4;
          b.close();
        },
        () => {},
      );
    },
  };
}

/** The bytes of a base64 data URL ("data:image/jpeg;base64,…"), without fetch. */
export function dataUrlBlob(url: string): Blob {
  const comma = url.indexOf(',');
  const head = url.slice(5, comma);
  if (comma < 0 || !head.endsWith(';base64')) throw new Error('Not a base64 data URL');
  const bin = atob(url.slice(comma + 1));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: head.slice(0, -';base64'.length) });
}

/** A scene image from a data URL of `width` × `height` pixels (the map builder's layers carry their rasters so). */
export const imageFromDataUrl = (url: string, width: number, height: number): SceneImage =>
  sceneImage(dataUrlBlob(url), width, height);
