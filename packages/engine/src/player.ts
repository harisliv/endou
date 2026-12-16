// The preview: a canvas the engine draws at the playhead. The playhead lives here, outside any UI
// framework, so playing and scrubbing never re-render the page around it.

import { createBackend } from './canvas2d';
import type { Scene } from './drawlist';

export type Player = Awaited<ReturnType<typeof createPlayer>>;

export async function createPlayer(
  canvas: HTMLCanvasElement,
  scene: Scene,
  { resolution = 1, loop = true }: { resolution?: number; loop?: boolean } = {},
) {
  const backend = await createBackend({
    width: scene.width,
    height: scene.height,
    faces: scene.faces,
    canvas,
    resolution,
    images: scene.images,
  });
  let frame = -1;
  let playing = false;
  let raf = 0;
  /** The time the playhead was at frame 0. */
  let origin = 0;
  const listeners = new Set<(frame: number) => void>();
  const stateListeners = new Set<(playing: boolean) => void>();
  const setPlaying = (on: boolean) => {
    if (playing === on) return;
    playing = on;
    for (const l of stateListeners) l(on);
  };
  const stats = { drawn: 0, skipped: 0, drawMs: 0 };

  /** Font files still loading for a frame (Greek, a fallback face): the frame is drawn when they are in. */
  let waiting: Promise<void> | null = null;
  let disposed = false;

  function show(f: number) {
    if (f === frame) return;
    if (frame >= 0 && f > frame + 1) stats.skipped += f - frame - 1;
    frame = f;
    const nodes = scene.sceneAt(f);
    const fontsReady = backend.prepare(nodes);
    if (fontsReady) {
      // Never paint a frame without its fonts: keep the last frame up, then draw whatever frame is current.
      if (!waiting)
        waiting = fontsReady.then(
          () => {
            waiting = null;
            if (disposed) return;
            const now = frame;
            frame = -1;
            show(now);
          },
          () => {
            waiting = null;
          },
        );
      return;
    }
    const t = performance.now();
    backend.draw(nodes);
    stats.drawMs += performance.now() - t;
    stats.drawn++;
    for (const l of listeners) l(f);
  }

  function tick(now: number) {
    if (!playing) return;
    let f = Math.floor(((now - origin) * scene.fps) / 1000);
    if (f >= scene.frames) {
      if (loop) {
        origin = now;
        f = 0;
        frame = -1;
      } else {
        f = scene.frames - 1;
        setPlaying(false);
      }
    }
    show(f);
    if (playing) raf = requestAnimationFrame(tick);
  }

  function play() {
    if (playing || disposed) return;
    setPlaying(true);
    origin = performance.now() - (Math.max(0, frame) * 1000) / scene.fps;
    raf = requestAnimationFrame(tick);
  }

  function pause() {
    cancelAnimationFrame(raf);
    setPlaying(false);
  }

  return {
    get frame() {
      return Math.max(0, frame);
    },
    get playing() {
      return playing;
    },
    play,
    pause,
    toggle: () => (playing ? pause() : play()),
    seek(f: number) {
      const to = Math.min(scene.frames - 1, Math.max(0, Math.round(f)));
      origin = performance.now() - (to * 1000) / scene.fps;
      frame = -1;
      show(to);
    },
    onFrame(listener: (frame: number) => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    /** Called with true when the player starts playing and false when it stops (pause, or the end without loop). */
    onPlayState(listener: (playing: boolean) => void) {
      stateListeners.add(listener);
      return () => void stateListeners.delete(listener);
    },
    /** Frames drawn and frames the playhead passed without drawing, since the last reset. */
    stats: () => ({ ...stats }),
    resetStats() {
      stats.drawn = stats.skipped = stats.drawMs = 0;
    },
    dispose() {
      disposed = true;
      playing = false;
      cancelAnimationFrame(raf);
      listeners.clear();
      stateListeners.clear();
      backend.dispose();
    },
  };
}
