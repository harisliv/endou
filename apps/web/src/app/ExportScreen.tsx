// What the stage shows while a story renders and until its file is dealt with. The story itself is unmounted
// meanwhile, so the render gets the phone to itself: the flight over the road (ExportRoad.tsx) is transforms and
// opacity only, which the browser's compositor plays by itself while the main thread draws the video's frames.
// Keep it that way: no canvas, WebGL, filters, backdrop blur or per-frame JavaScript on this screen.

import { downloadFile } from '@endou/story/export/exportVideo';
import type { Format } from '@endou/story/story/Story';
import { useEffect, useRef } from 'react';
import { useCloseRequest } from '@/hooks/use-close-request';
import { ExportRoad } from './ExportRoad';
import { Icon } from './icons';
import { isInstalled, isIOS } from './pwa';

/**
 * An iPhone's Home Screen app may open a downloaded file with no way back to endou, and its share sheet can save to
 * Photos anyway, so there the sheet does both, and is tried again if it fails.
 */
export const SHEET_SAVES = isIOS && isInstalled;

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
  onCancel,
  onShare,
  onClose,
  onHome,
  previous,
  error,
  back = 'Back to story',
}: {
  state: ExportScreenState;
  onCancel: () => void;
  onShare: (file: File) => void;
  /** Back to what was exported. */
  onClose: () => void;
  onHome: () => void;
  previous: PreviousActivity | null;
  /** Why the previous activity couldn't be opened. */
  error: string | null;
  back?: string;
}) {
  // The Export button that had the focus is gone.
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus({ preventScroll: true }), []);

  useCloseRequest(true, state.kind === 'rendering' ? onCancel : onClose);

  const image = state.kind === 'ready' && state.file.type === 'image/png';
  const problem = error ?? previous?.error;

  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="region"
      aria-label="Export"
      className="export absolute inset-0 flex flex-col px-4 pt-[calc(10px+env(safe-area-inset-top))] pb-[calc(16px+env(safe-area-inset-bottom))] outline-none"
    >
      <ExportRoad moving={state.kind === 'rendering'} />
      <div
        className="export-dawn"
        style={{ opacity: 0.48 + 0.0052 * (state.kind === 'rendering' ? state.percent : 100) }}
      />
      <div className="export-spark" />
      <div className="export-fade" />

      <div className="relative h-9 flex-none">
        {state.kind !== 'rendering' && (
          <button
            type="button"
            className="-ml-1.5 flex h-9 items-center gap-1 pr-3 text-[15px] font-semibold"
            onClick={onClose}
          >
            <Icon name="prev" /> {back}
          </button>
        )}
      </div>

      {/* Just above the horizon. */}
      <div className="absolute inset-x-4 bottom-[48.5%] text-center">
        {state.kind === 'rendering' ? (
          <>
            <p className="m-0 text-lg font-medium text-[#e5e2fb]">
              {state.format === 'video' ? 'Exporting video' : 'Making your image…'}
            </p>
            {state.format === 'video' && <Counter percent={state.percent} />}
          </>
        ) : (
          <div role="status">
            <h2 className="m-0 text-[30px] leading-tight font-extrabold tracking-[-0.02em]">
              {state.kind === 'done' ? 'All done' : image ? 'Your image is ready' : 'Your video is ready'}
            </h2>
            <p className="m-0 mt-1 text-sm text-soft">
              {state.kind === 'done'
                ? state.message
                : SHEET_SAVES
                  ? `Pick Instagram, then Story, or Save ${image ? 'Image' : 'Video'} to keep it in Photos.`
                  : 'Pick Instagram, then Story.'}
            </p>
          </div>
        )}
      </div>

      {state.kind === 'rendering' ? (
        <div className="relative mt-auto flex flex-none flex-col items-center gap-4">
          {state.format === 'video' && <p className="m-0 text-sm text-soft">Keep this screen open</p>}
          <button
            type="button"
            className="h-12 min-w-36 rounded-full border border-white/14 bg-white/5 px-6 text-[15px] font-semibold transition-transform active:scale-[0.98]"
            onClick={onCancel}
          >
            Cancel
          </button>
        </div>
      ) : (
        <div className="relative mt-auto flex flex-none flex-col gap-2.5">
          {state.kind === 'ready' && (
            <div className="flex gap-2.5">
              <button
                type="button"
                className={`${buttonShape} flex-1 bg-swim text-primary-foreground`}
                onClick={() => onShare(state.file)}
              >
                {SHEET_SAVES ? 'Share or save' : 'Share to Instagram'}
              </button>
              {!SHEET_SAVES && (
                <button type="button" className={flatButton} onClick={() => downloadFile(state.file)}>
                  Save
                </button>
              )}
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

// Condensed figures on a 60 by 100 grid, all as wide as each other so the counter doesn't jitter, and drawn here so it
// never waits for a font.
const SIX =
  'M57 28H37Q37 18 30 18Q23 18 23 28V41Q28 35 37 35Q58 35 58 61V72Q58 100 30 100Q2 100 2 72V28Q2 0 30 0Q57 0 57 28M30 52Q23 52 23 61V73Q23 82 30 82Q37 82 37 73V61Q37 52 30 52';
const DIGITS = [
  'M30 0Q58 0 58 28V72Q58 100 30 100Q2 100 2 72V28Q2 0 30 0M30 18Q23 18 23 27V73Q23 82 30 82Q37 82 37 73V27Q37 18 30 18',
  'M9 13L27 2H46V98H25V25L9 34Z',
  'M3 32V26Q3 0 30 0Q57 0 57 27Q57 42 46 55L26 80H57V98H3V81L32 43Q37 36 37 27Q37 18 30 18Q23 18 23 27V32Z',
  'M3 30V26Q3 0 30 0Q57 0 57 26Q57 42 46 48Q58 53 58 71Q58 100 30 100Q2 100 2 73V68H23V73Q23 82 30 82Q37 82 37 71Q37 58 28 58H21V40H28Q36 40 36 28Q36 18 30 18Q23 18 23 27V30Z',
  'M1 62L24 2H49V61H58V79H49V98H29V79H1ZM18 61H30V26Z',
  'M5 2H55V20H24L23 38Q28 33 37 33Q58 33 58 61V72Q58 100 30 100Q2 100 2 73V69H23V73Q23 82 30 82Q37 82 37 73V60Q37 51 30 51Q24 51 23 57H4Z',
  SIX,
  'M3 2H57V19L32 98H10L35 20H3Z',
  'M30 0Q57 0 57 26Q57 42 46 48Q58 54 58 72Q58 100 30 100Q2 100 2 72Q2 54 14 48Q3 42 3 26Q3 0 30 0M30 17Q23 17 23 28Q23 39 30 39Q37 39 37 28Q37 17 30 17M30 57Q23 57 23 70Q23 83 30 83Q37 83 37 70Q37 57 30 57',
  SIX,
];
const PERCENT =
  'M61 2H75L22 98H8ZM18 1Q35 1 35 18V29Q35 46 18 46Q1 46 1 29V18Q1 1 18 1M18 12Q14 12 14 18V29Q14 35 18 35Q22 35 22 29V18Q22 12 18 12M65 54Q82 54 82 71V82Q82 99 65 99Q48 99 48 82V71Q48 54 65 54M65 65Q61 65 61 71V82Q61 88 65 88Q69 88 69 82V71Q69 65 65 65';

function Counter({ percent }: { percent: number }) {
  return (
    <div
      className="export-counter mt-4"
      role="progressbar"
      aria-label="Export progress"
      aria-valuenow={percent}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      {String(percent)
        .split('')
        .map((n, i) => (
          <svg key={i} viewBox="0 0 60 100" aria-hidden="true">
            {/* A 9 is a 6 turned over. */}
            <path d={DIGITS[+n]} transform={n === '9' ? 'rotate(180 30 50)' : undefined} />
          </svg>
        ))}
      <svg viewBox="0 0 83 100" aria-hidden="true">
        <path d={PERCENT} />
      </svg>
    </div>
  );
}
