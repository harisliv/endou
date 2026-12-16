// The story on the stage: a canvas the engine's player draws (@endou/engine/player). The playhead lives in the
// player, outside React: playing and scrubbing never re-render the app, and the Transport reads the frame from the
// player directly. In the image format it shows the closing card, the frame Export makes the PNG from.
//
// A new story (another theme, an option) gets a new player on a new canvas, swapped in once its first frame is
// drawn, so nothing flashes. It carries on from the old one's frame and play state; a new length starts again from
// the top, as it always has.

import { createPlayer, type Player } from '@endou/engine/player';
import type { Story } from '@endou/engine/story';
import { useEffect, useRef } from 'react';

export function Preview({
  story,
  still,
  onPlayer,
}: {
  story: Story;
  /** Show the closing card, paused (the image format). */
  still: boolean;
  /** The player while it plays the video; null for a still or once it is gone. */
  onPlayer: (player: Player | null) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const live = useRef<{ player: Player; story: Story } | null>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let cancelled = false;
    const canvas = document.createElement('canvas');
    canvas.className = 'absolute inset-0 block size-full';
    canvas.setAttribute('aria-hidden', 'true');
    // Draw at the screen's pixels, never above the story's own 1080 × 1920.
    const resolution = Math.min(1, (el.clientWidth * devicePixelRatio) / story.scene.width) || 1;
    createPlayer(canvas, story.scene, { resolution }).then(
      (player) => {
        if (cancelled) return player.dispose();
        const before = live.current;
        const resume =
          before && !still && before.story.length === story.length && before.player.frame > 0
            ? { frame: before.player.frame, playing: before.player.playing }
            : null;
        // Swap canvases once the new one shows a frame (a frame waits for any font file its text still needs).
        const off = player.onFrame(() => {
          off();
          if (cancelled) return player.dispose();
          el.replaceChildren(canvas);
          before?.player.dispose();
          live.current = { player, story };
          onPlayer(still ? null : player);
          if (!still && (resume?.playing ?? true)) player.play();
        });
        player.seek(still ? story.closingFrame : (resume?.frame ?? 0));
      },
      (e: unknown) => {
        if (!cancelled) console.error('The preview could not start:', e);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [story, still]);

  useEffect(
    () => () => {
      live.current?.player.dispose();
      live.current = null;
      onPlayer(null);
    },
    [],
  );

  return (
    <div
      ref={host}
      className="absolute inset-0"
      // A tap on the story plays or pauses it.
      onClick={() => !still && live.current?.player.toggle()}
    />
  );
}
