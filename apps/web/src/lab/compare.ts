// Development only: renders the same stills here and in the old app (legacy/, in an iframe) and compares pixels.

import { THEMES, type ThemeFamily } from '@endou/core/story/themes';
import { endFrame, pacing, STORY_LENGTHS, type StoryLength } from '@endou/core/story/timeline';
import type { View } from '@endou/core/story/select';
import { exportStory, renderFrame, type Story } from '@endou/story/story/Story';
import { checkExportSupport } from '@endou/story/export/exportVideo';
import { labStory, type LabParams } from './labStory';

export const LEGACY_ORIGIN = 'http://localhost:5173';

export type Case = { params: LabParams; frame: number; label: string };
export type Result = Case & { diff: number; error?: string; ours?: string; theirs?: string };

const FAMILY_DEMO: Record<ThemeFamily, { demo: string; view: View }> = {
  run: { demo: 'Morning Run', view: 'route' },
  bike: { demo: 'Gravel Loop', view: 'route' },
  swim: { demo: 'Open water', view: 'route' },
  track: { demo: 'Track Tuesday 8×400', view: 'track' },
  treadmill: { demo: 'Treadmill 5×1 km', view: 'treadmill' },
  indoor: { demo: 'Trainer: 6×4 min', view: 'indoor' },
  pool: { demo: 'Pool 10×100', view: 'pool' },
};

/** Intro, middle of the journey and the closing card of a story of this length. */
function keyFrames(length: StoryLength): number[] {
  const p = pacing(length);
  const frames = [
    Math.max(0, Math.min(p.introEnd, 15)),
    Math.round((Math.max(0, p.introEnd) + p.drawEnd) / 2),
    endFrame(length),
  ];
  return [...new Set(frames)];
}

/** Every theme of every family at 30 s, plus every length for each family's first theme and the triathlon. */
export function allCases(): Case[] {
  const cases: Case[] = [];
  for (const [family, themes] of Object.entries(THEMES) as [ThemeFamily, (typeof THEMES)[ThemeFamily]][]) {
    const { demo, view } = FAMILY_DEMO[family];
    themes.forEach((t, i) => {
      for (const length of i === 0 ? STORY_LENGTHS : ([30] as const)) {
        for (const frame of keyFrames(length)) {
          cases.push({
            params: { demo, view, themeId: t.id, length },
            frame,
            label: `${family} · ${t.name} · ${length}s @${frame}`,
          });
        }
      }
    });
  }
  for (const leg of [0, 2, 4]) {
    for (const frame of keyFrames(30)) {
      cases.push({
        params: { demo: 'Triathlon', view: 'route', leg, length: 30 },
        frame,
        label: `triathlon leg ${leg} @${frame}`,
      });
    }
  }
  return cases;
}

let legacyFrame: HTMLIFrameElement | null = null;
let nextId = 1;
const pending = new Map<number, (r: { png?: ArrayBuffer; error?: string }) => void>();

function legacy(): Promise<HTMLIFrameElement> {
  if (legacyFrame) return Promise.resolve(legacyFrame);
  return new Promise((resolve) => {
    const f = document.createElement('iframe');
    f.src = `${LEGACY_ORIGIN}/?lab`;
    // Rendering measures the DOM, so the frame has to be laid out, and Chrome throttles cross-origin
    // frames outside the viewport: keep it on screen but invisible.
    f.style.cssText = 'position:fixed;left:0;top:0;width:1200px;height:900px;border:0;opacity:0;pointer-events:none';
    window.addEventListener('message', (e) => {
      if (e.origin !== LEGACY_ORIGIN) return;
      if (e.data?.ready) {
        legacyFrame = f;
        resolve(f);
      } else if (typeof e.data?.id === 'number') {
        pending.get(e.data.id)?.(e.data);
        pending.delete(e.data.id);
      }
    });
    document.body.append(f);
  });
}

export async function legacyStill(params: LabParams, frame: number): Promise<Blob> {
  const f = await legacy();
  const id = nextId++;
  const res = await new Promise<{ png?: ArrayBuffer; error?: string }>((resolve) => {
    pending.set(id, resolve);
    f.contentWindow!.postMessage({ id, params, frame }, LEGACY_ORIGIN);
  });
  if (!res.png) throw new Error(`legacy: ${res.error}`);
  return new Blob([res.png], { type: 'image/png' });
}

async function pixels(blob: Blob): Promise<ImageData> {
  const bmp = await createImageBitmap(blob);
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const ctx = c.getContext('2d')!;
  ctx.drawImage(bmp, 0, 0);
  return ctx.getImageData(0, 0, bmp.width, bmp.height);
}

/** Share of pixels where any channel differs by more than 8. */
function difference(a: ImageData, b: ImageData): number {
  if (a.width !== b.width || a.height !== b.height) {
    console.warn(`[lab] size ${a.width}×${a.height} vs ${b.width}×${b.height}`);
    return 1;
  }
  let n = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    if (
      Math.abs(a.data[i] - b.data[i]) > 8 ||
      Math.abs(a.data[i + 1] - b.data[i + 1]) > 8 ||
      Math.abs(a.data[i + 2] - b.data[i + 2]) > 8
    )
      n++;
  }
  return n / (a.width * a.height);
}

const stories = new Map<string, Promise<Story>>();

export async function runCase(c: Case, keepImages: boolean): Promise<Result> {
  try {
    const key = JSON.stringify(c.params);
    if (!stories.has(key)) stories.set(key, labStory(c.params));
    const story = await stories.get(key)!;
    const [ours, theirs] = [await renderFrame(story, c.frame), await legacyStill(c.params, c.frame)];
    const diff = difference(await pixels(ours), await pixels(theirs));
    const keep = keepImages || diff > 0;
    return {
      ...c,
      diff,
      ours: keep ? URL.createObjectURL(ours) : undefined,
      theirs: keep ? URL.createObjectURL(theirs) : undefined,
    };
  } catch (e) {
    return { ...c, diff: 1, error: e instanceof Error ? e.message : String(e) };
  }
}

/** Exports a story as an MP4 and reads it back: size, duration and the size of its video. */
export async function exportCheck(params: LabParams) {
  const unsupported = await checkExportSupport();
  if (unsupported) return { unsupported };
  const story = await labStory(params);
  const t0 = performance.now();
  const file = await exportStory(story, 'video', 'lab', () => {});
  const seconds = (performance.now() - t0) / 1000;
  const video = document.createElement('video');
  video.src = URL.createObjectURL(file);
  await new Promise((r, j) => {
    video.onloadedmetadata = r;
    video.onerror = () => j(new Error('MP4 does not decode'));
  });
  return {
    type: file.type,
    bytes: file.size,
    duration: video.duration,
    width: video.videoWidth,
    height: video.videoHeight,
    renderSeconds: seconds,
  };
}
