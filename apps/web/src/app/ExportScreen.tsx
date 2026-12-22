// What the stage shows while a story renders and until its file is dealt with. The story itself is unmounted
// meanwhile, so the render gets the phone to itself: the sport turning in 3D here is CSS transforms and opacity
// only, which the browser's compositor plays by itself while the main thread draws the video's frames.
// Keep it that way: no canvas, WebGL, filters, backdrop blur or per-frame JavaScript on this screen.

import { downloadFile } from '@endou/story/export/exportVideo';
import type { Format } from '@endou/story/story/Story';
import { memo, useEffect, useRef, type CSSProperties } from 'react';
import { Progress } from '@/components/ui/progress';
import { Icon } from './icons';
import { sportColor, SportMarks, type SportIconName } from './SportIcon';

export type ExportScreenState =
  | { kind: 'rendering'; format: Format; percent: number }
  | { kind: 'ready'; file: File }
  | { kind: 'done'; message: string };

export type PreviousActivity = {
  /** Null while it is on a page of the list not loaded yet. */
  name: string | null;
  loading: boolean;
  error: string | null;
  open: () => void;
};

const buttonShape =
  'flex h-12 min-w-0 items-center justify-center gap-2 rounded-2xl px-4 text-[15px] font-semibold transition-transform active:scale-[0.98] disabled:opacity-60';
const flatButton = `${buttonShape} border border-white/12 bg-[#161c28] text-white`;

export function ExportScreen({
  state,
  icon,
  onCancel,
  onShare,
  onClose,
  onHome,
  previous,
  error,
}: {
  state: ExportScreenState;
  icon: SportIconName;
  onCancel: () => void;
  onShare: (file: File) => void;
  /** Back to the story that was exported. */
  onClose: () => void;
  onHome: () => void;
  previous: PreviousActivity | null;
  /** Why the previous activity couldn't be opened. */
  error: string | null;
}) {
  // The Export button that had the focus is gone.
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus({ preventScroll: true }), []);

  const image = state.kind === 'ready' && state.file.type === 'image/png';
  const problem = error ?? previous?.error;

  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="region"
      aria-label="Export"
      className="absolute inset-0 flex flex-col bg-[#05070b] px-4 pt-[calc(10px+env(safe-area-inset-top))] pb-[calc(16px+env(safe-area-inset-bottom))] outline-none"
      style={{ '--sport': sportColor(icon) } as CSSProperties}
    >
      <div className="relative z-10 h-9 flex-none">
        {state.kind !== 'rendering' && (
          <button
            type="button"
            className="-ml-1.5 flex h-9 items-center gap-1 pr-3 text-[15px] font-semibold"
            onClick={onClose}
          >
            <Icon name="prev" /> Back to story
          </button>
        )}
      </div>

      <SpinningSport icon={icon} />

      {state.kind === 'rendering' ? (
        <div className="flex flex-none flex-col items-center gap-4">
          {state.format === 'video' ? (
            <>
              <p className="m-0 text-[64px] leading-none font-extrabold tracking-[-0.04em] tabular-nums">
                {state.percent}
                <span className="text-[32px] text-soft">%</span>
              </p>
              <Progress value={state.percent} className="w-full max-w-60" aria-label="Export progress" />
              <p className="m-0 text-sm text-soft">Making your video. Keep this screen open.</p>
            </>
          ) : (
            <p className="m-0 text-sm text-soft">Making your image…</p>
          )}
          <button type="button" className={`${flatButton} w-full`} onClick={onCancel}>
            Cancel
          </button>
        </div>
      ) : (
        <div className="flex flex-none flex-col gap-2.5">
          <div role="status" className="pb-2 text-center">
            <h2 className="m-0 text-[26px] leading-tight font-extrabold tracking-[-0.02em]">
              {state.kind === 'done' ? 'All done' : image ? 'Your image is ready' : 'Your video is ready'}
            </h2>
            <p className="m-0 mt-1 text-sm text-soft">
              {state.kind === 'done' ? state.message : 'Pick Instagram, then Story.'}
            </p>
          </div>
          {state.kind === 'ready' && (
            <div className="flex gap-2.5">
              <button
                type="button"
                className={`${buttonShape} flex-1 bg-swim text-primary-foreground`}
                onClick={() => onShare(state.file)}
              >
                Share to Instagram
              </button>
              <button type="button" className={flatButton} onClick={() => downloadFile(state.file)}>
                Save
              </button>
            </div>
          )}
          <div className="flex gap-2.5">
            {previous && (
              <button
                type="button"
                className={`${flatButton} h-14 flex-1 flex-col gap-0 leading-tight`}
                disabled={previous.loading}
                onClick={previous.open}
              >
                <span>Previous activity</span>
                {(previous.loading || previous.name) && (
                  <small className="max-w-full truncate text-xs font-normal text-soft">
                    {previous.loading ? 'Getting your activity…' : previous.name}
                  </small>
                )}
              </button>
            )}
            <button type="button" className={`${flatButton} h-14 ${previous ? '' : 'flex-1'}`} onClick={onHome}>
              <Icon name="home" /> Home
            </button>
          </div>
          {problem && (
            <p role="alert" className="m-0 text-center text-[13px] text-rose-200">
              {problem}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/** Copies of the icon stacked in depth, which read as one solid figure. */
const LAYERS = 9;

/** The activity's sport as a solid figure on a turntable. Memoized: progress never touches it. */
const SpinningSport = memo(function SpinningSport({ icon }: { icon: SportIconName }) {
  return (
    <div className="export-scene" aria-hidden="true">
      <div className="export-world">
        {[0, 1, 2].map((i) => (
          <i key={i} className="export-ripple" style={{ animationDelay: `${i * -1.2}s` }} />
        ))}
        <Orbit className="export-orbit" />
        <Orbit className="export-orbit export-orbit-back" />
        <div className="export-figure">
          {Array.from({ length: LAYERS }, (_, i) => (
            <span
              key={i}
              style={{ transform: `translateZ(calc(var(--size) * ${((i / (LAYERS - 1) - 0.5) * 0.13).toFixed(4)}))` }}
            >
              <SportMarks icon={icon} shaded={i > 0 && i < LAYERS - 1} />
            </span>
          ))}
        </div>
      </div>
    </div>
  );
});

const TAIL = 28;
const at = (deg: number) => {
  const a = (deg * Math.PI) / 180;
  return `${(100 + 96 * Math.cos(a)).toFixed(2)} ${(100 + 96 * Math.sin(a)).toFixed(2)}`;
};

/** A ring with a comet running round it: the tail is drawn once, and only the ring turns. */
function Orbit({ className }: { className: string }) {
  return (
    <div className={className}>
      <svg viewBox="0 0 200 200" fill="none" stroke="currentColor">
        <circle cx={100} cy={100} r={96} strokeWidth={0.5} opacity={0.22} />
        {Array.from({ length: TAIL }, (_, i) => (
          <path
            key={i}
            d={`M${at(i * 5)}A96 96 0 0 1 ${at((i + 1) * 5 + 0.4)}`}
            strokeWidth={0.6 + (1.8 * i) / TAIL}
            opacity={((i + 1) / TAIL) ** 2}
          />
        ))}
        <circle
          cx={at(TAIL * 5).split(' ')[0]}
          cy={at(TAIL * 5).split(' ')[1]}
          r={2.8}
          fill="currentColor"
          stroke="none"
        />
      </svg>
    </div>
  );
}
