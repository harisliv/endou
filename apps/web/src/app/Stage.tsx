// The story stage: the story fills the screen at 9:16 with its controls laid over it. In browse mode
// it keeps playing, dimmed, behind the activity list; in story mode the controls fade while it plays untouched.

import type { PlayerRef } from '@remotion/player';
import { FAMILY_LABEL } from '@endou/core/story/select';
import { THEMES, type Theme, type ThemeFamily } from '@endou/core/story/themes';
import { endFrame, STORY_LENGTHS, type StoryLength } from '@endou/core/story/timeline';
import { checkExportSupport, canShareFile, downloadFile, shareFile } from '@endou/story/export/exportVideo';
import { loadThemeFonts } from '@endou/story/story/fonts';
import { exportStory, StoryPreview, type Format } from '@endou/story/story/Story';
import { useCallback, useEffect, useRef, useState, ViewTransition } from 'react';
import { Toggle, ToggleGroup } from '@/components/animate-ui/components/base/toggle-group';
import { Progress } from '@/components/ui/progress';
import { Slider } from '@/components/ui/slider';
import type { Picked } from './feed';
import { Icon } from './icons';
import { OptionsSheet } from './OptionsSheet';
import { ThemeGallery } from './ThemeGallery';
import type { StoryState } from './useStory';
import type { Workout } from './useWorkout';
import { WorkoutSheet } from './WorkoutSheet';

type ExportState =
  | { kind: 'idle' }
  | { kind: 'rendering'; progress: number }
  | { kind: 'ready'; file: File }
  | { kind: 'done'; message: string }
  | { kind: 'error'; message: string };

/** What each story length leaves in, for the length button's label. */
const LENGTH_HINT: Record<StoryLength, string> = {
  30: 'everything plays out',
  20: 'splits and laps land one by one',
  15: 'the finished route, then the totals',
  10: 'just the totals',
  5: 'the closing card fading in',
};

export function Stage({
  mode,
  picked,
  loading,
  error,
  s,
  workout,
  onBack,
}: {
  mode: 'browse' | 'story';
  picked: Picked | null;
  loading: boolean;
  error: string | null;
  s: StoryState;
  workout: Workout;
  onBack: () => void;
}) {
  const { story, theme, family } = s;
  const [format, setFormat] = useState<Format>('video');
  const [player, setPlayer] = useState<PlayerRef | null>(null);
  const [playing, setPlaying] = useState(true);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [workoutOpen, setWorkoutOpen] = useState(false);
  const [exportState, setExportState] = useState<ExportState>({ kind: 'idle' });
  const abortRef = useRef<AbortController | null>(null);

  // Controls fade out while the story plays untouched, so the whole frame shows.
  const [awake, setAwake] = useState(true);
  const sleepRef = useRef<number | undefined>(undefined);
  const wake = useCallback(() => {
    setAwake(true);
    window.clearTimeout(sleepRef.current);
    sleepRef.current = window.setTimeout(() => setAwake(false), 2800);
  }, []);
  useEffect(() => wake(), [story, wake]);

  useEffect(() => {
    if (!player) return;
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    player.addEventListener('play', onPlay);
    player.addEventListener('pause', onPause);
    setPlaying(player.isPlaying());
    return () => {
      player.removeEventListener('play', onPlay);
      player.removeEventListener('pause', onPause);
    };
  }, [player]);

  // A rendered file goes stale as soon as the story settings change.
  useEffect(() => {
    setExportState((e) => (e.kind === 'ready' || e.kind === 'done' ? { kind: 'idle' } : e));
  }, [story, format]);

  // Leaving the story closes the sheets.
  useEffect(() => {
    if (mode !== 'browse') return;
    setOptionsOpen(false);
    setWorkoutOpen(false);
  }, [mode]);

  // A story with laps opens on its workout, once per visit, until the athlete has confirmed the laps.
  const autoOpened = useRef<string | null>(null);
  useEffect(() => {
    if (mode !== 'story' || !picked || picked.ids.length === 0 || picked.activity.laps.length < 2) return;
    if (workout.labels !== null || autoOpened.current === picked.key) return;
    autoOpened.current = picked.key;
    setWorkoutOpen(true);
  }, [mode, picked, workout.labels]);

  const onExport = async () => {
    if (!story || !theme) return;
    // A still is drawn on a canvas, so only video needs WebCodecs.
    const unsupported = format === 'video' ? await checkExportSupport() : null;
    if (unsupported) {
      setExportState({ kind: 'error', message: unsupported });
      return;
    }
    const ac = new AbortController();
    abortRef.current = ac;
    setExportState({ kind: 'rendering', progress: 0 });
    try {
      await loadThemeFonts(theme);
      const file = await exportStory(
        story,
        format,
        picked?.name || 'story',
        (progress) => setExportState({ kind: 'rendering', progress }),
        ac.signal,
      );
      // Sharing needs a fresh tap, so phones get a Share button instead of sharing here.
      if (canShareFile(file)) {
        setExportState({ kind: 'ready', file });
      } else {
        downloadFile(file);
        const size =
          format === 'image' ? `${Math.round(file.size / 1e3)} KB PNG` : `${(file.size / 1e6).toFixed(1)} MB MP4`;
        setExportState({ kind: 'done', message: `Saved ${size}.` });
      }
    } catch (e) {
      if (ac.signal.aborted) setExportState({ kind: 'idle' });
      else setExportState({ kind: 'error', message: e instanceof Error ? e.message : String(e) });
    }
  };

  const onShare = async (file: File) => {
    const how = await shareFile(file);
    if (how === 'shared') setExportState({ kind: 'done', message: 'Shared.' });
    else if (how === 'failed') {
      downloadFile(file);
      setExportState({
        kind: 'done',
        message: `Sharing isn't available here, so the ${file.type === 'image/png' ? 'PNG' : 'MP4'} was saved instead.`,
      });
    }
  };

  const rendering = exportState.kind === 'rendering';
  const status = error ?? s.mapError;
  const asleep =
    mode === 'story' &&
    !awake &&
    !!story &&
    format === 'video' &&
    playing &&
    !optionsOpen &&
    exportState.kind === 'idle' &&
    !status;

  return (
    <section
      className="@container-[size] absolute inset-0 flex items-center justify-center"
      style={{ pointerEvents: mode === 'browse' ? 'none' : undefined }}
      aria-hidden={mode === 'browse' || undefined}
      onPointerDown={wake}
      onPointerMove={wake}
    >
      <div
        className="relative aspect-[1080/1920] w-[min(100cqw,100cqh*9/16)] transition-opacity duration-300"
        style={{ opacity: mode === 'browse' ? 0.85 : 1 }}
      >
        {story ? (
          <StoryPreview story={story} format={format} onRef={setPlayer} />
        ) : (
          mode === 'story' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3.5 p-6 text-center text-muted-foreground">
              {(loading || s.building) && (
                <span
                  className="size-7 animate-spin rounded-full border-[3px] border-line border-t-swim"
                  aria-label="Loading"
                />
              )}
              <span>
                {loading ? 'Getting your activity…' : s.building ? 'Drawing map…' : 'No story for this activity yet.'}
              </span>
            </div>
          )
        )}
      </div>

      {mode === 'story' && (
        <ViewTransition default="controls">
          <div className="pointer-events-none absolute inset-0">
            {/* While the controls are hidden, the first tap only brings them back. */}
            {asleep && (
              <button
                type="button"
                className="pointer-events-auto absolute inset-0 size-full"
                aria-label="Show controls"
                onClick={wake}
              />
            )}

            <div
              className="pointer-events-none absolute inset-x-0 top-0 flex items-center gap-1.5 bg-gradient-to-b from-black/55 to-transparent p-2.5 pb-7 pt-[calc(10px+env(safe-area-inset-top))] transition-opacity duration-300 *:pointer-events-auto"
              style={{ opacity: asleep ? 0 : 1 }}
            >
              <button type="button" className="pill w-9 flex-none p-0" aria-label="Back to activities" onClick={onBack}>
                <Icon name="prev" />
              </button>
              {theme && family && (
                <ThemePicker family={family} theme={theme} onChange={s.setTheme} disabled={rendering} />
              )}
              {s.activity && (
                <button
                  type="button"
                  className="pill w-9 flex-none p-0 aria-expanded:bg-white/90 aria-expanded:text-background"
                  aria-expanded={optionsOpen}
                  aria-label="Story options"
                  onClick={() => setOptionsOpen((o) => !o)}
                >
                  <Icon name="sliders" />
                </button>
              )}
            </div>

            {status && (
              <div className="pointer-events-auto absolute inset-x-2.5 top-[58px] rounded-xl border border-hr/50 bg-[rgba(12,15,22,0.85)] px-3 py-2.5 text-[13px] text-rose-200">
                {status}
              </div>
            )}

            {story && (
              <div
                className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col gap-1.5 bg-gradient-to-t from-black/55 to-transparent p-2.5 pt-6 pb-[calc(10px+env(safe-area-inset-bottom))] transition-opacity duration-300 *:pointer-events-auto"
                style={{ opacity: asleep ? 0 : 1 }}
              >
                {exportState.kind === 'rendering' ? (
                  <div className="flex items-center gap-2">
                    <Progress value={exportState.progress * 100} className="flex-1" aria-label="Export progress" />
                    <span className="min-w-10 text-right text-sm text-white tabular-nums">
                      {Math.round(exportState.progress * 100)}%
                    </span>
                    <button type="button" className="pill" onClick={() => abortRef.current?.abort()}>
                      Cancel
                    </button>
                  </div>
                ) : exportState.kind === 'ready' ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      className="pill h-11 flex-1 border-transparent bg-swim text-[15px] text-primary-foreground"
                      onClick={() => onShare(exportState.file)}
                    >
                      Share to Instagram
                    </button>
                    <button type="button" className="pill" onClick={() => downloadFile(exportState.file)}>
                      Save
                    </button>
                  </div>
                ) : (
                  <>
                    <FormatToggle format={format} onChange={setFormat} />
                    <div className="flex items-center gap-2">
                      {format === 'video' && (
                        <Transport
                          player={player}
                          playing={playing}
                          length={s.story!.props.length}
                          onLength={s.setLength}
                        />
                      )}
                      <button
                        type="button"
                        className={`pill border-transparent bg-swim text-primary-foreground ${format === 'image' ? 'h-11 flex-1 text-[15px]' : ''}`}
                        onClick={onExport}
                      >
                        {format === 'image' ? 'Export image' : 'Export'}
                      </button>
                    </div>
                  </>
                )}
                {exportState.kind === 'ready' && (
                  <Note>
                    {exportState.file.type === 'image/png' ? 'Image' : 'Video'} ready. Pick Instagram, then Story.
                  </Note>
                )}
                {exportState.kind === 'done' && <Note>{exportState.message}</Note>}
                {exportState.kind === 'error' && <Note error>Export failed: {exportState.message}</Note>}
              </div>
            )}

            {picked && (
              <OptionsSheet
                open={optionsOpen}
                onOpenChange={setOptionsOpen}
                picked={picked}
                s={s}
                onEditWorkout={() => {
                  setOptionsOpen(false);
                  setWorkoutOpen(true);
                }}
              />
            )}
            {picked && s.activity && (
              <WorkoutSheet
                open={workoutOpen}
                onOpenChange={setWorkoutOpen}
                activity={s.activity}
                onSave={workout.save}
              />
            )}
          </div>
        </ViewTransition>
      )}
    </section>
  );
}

function Note({ children, error }: { children: React.ReactNode; error?: boolean }) {
  return (
    <p className={`m-0 text-[13px] [text-shadow:0_1px_2px_rgba(0,0,0,0.6)] ${error ? 'text-rose-200' : 'text-white'}`}>
      {children}
    </p>
  );
}

/** Video or image: what the preview shows and what Export makes. */
function FormatToggle({ format, onChange }: { format: Format; onChange: (f: Format) => void }) {
  return (
    <ToggleGroup
      aria-label="Export as"
      className="self-center rounded-full border border-white/16 bg-[rgba(12,15,22,0.62)] p-[3px] backdrop-blur-[10px]"
      value={[format]}
      onValueChange={(v: string[]) => v[0] && onChange(v[0] as Format)}
    >
      {(['video', 'image'] as const).map((f) => (
        <Toggle
          key={f}
          value={f}
          className="h-[30px] rounded-full px-4 text-[13px] font-semibold text-white/75 data-[pressed]:text-background"
        >
          {f === 'video' ? 'Video' : 'Image'}
        </Toggle>
      ))}
    </ToggleGroup>
  );
}

/** The theme name opens the full-screen gallery; the arrows flick through themes while the story plays. */
function ThemePicker({
  family,
  theme,
  onChange,
  disabled,
}: {
  family: ThemeFamily;
  theme: Theme;
  onChange: (t: Theme) => void;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const list = THEMES[family];
  const i = list.findIndex((t) => t.id === theme.id);
  const step = (d: number) => onChange(list[(i + d + list.length) % list.length]);
  return (
    <div className="flex min-w-0 flex-1 items-center gap-1">
      <button
        type="button"
        className="pill w-9 flex-none p-0"
        aria-label="Previous theme"
        disabled={disabled}
        onClick={() => step(-1)}
      >
        <Icon name="prev" />
      </button>
      <button
        type="button"
        className="pill min-w-0 flex-1 justify-between"
        aria-haspopup="dialog"
        aria-label={`${FAMILY_LABEL[family]} theme: ${theme.name}. Show all themes`}
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        <span className="truncate">{theme.name}</span>
        <Icon name="grid" className="size-3 flex-none" />
      </button>
      <button
        type="button"
        className="pill w-9 flex-none p-0"
        aria-label="Next theme"
        disabled={disabled}
        onClick={() => step(1)}
      >
        <Icon name="next" />
      </button>
      <ThemeGallery
        open={open}
        onOpenChange={setOpen}
        family={family}
        label={FAMILY_LABEL[family]}
        theme={theme}
        onPick={onChange}
      />
    </div>
  );
}

/** Play/pause, a scrubber and the story length, laid over the bottom of the video. */
function Transport({
  player,
  playing,
  length,
  onLength,
}: {
  player: PlayerRef | null;
  playing: boolean;
  length: StoryLength;
  onLength: (l: StoryLength) => void;
}) {
  // Frame updates stay in here so the rest of the app doesn't re-render 30 times a second.
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    if (!player) return;
    // A new length mounts a new player, which starts from the top.
    setFrame(player.getCurrentFrame());
    const onFrame = (e: { detail: { frame: number } }) => setFrame(e.detail.frame);
    player.addEventListener('frameupdate', onFrame);
    return () => player.removeEventListener('frameupdate', onFrame);
  }, [player]);
  return (
    <>
      <button
        type="button"
        className="pill w-9 flex-none p-0"
        aria-label={playing ? 'Pause' : 'Play'}
        onClick={() => player?.toggle()}
      >
        <Icon name={playing ? 'pause' : 'play'} />
      </button>
      <Slider
        className="min-w-0 flex-1 py-3"
        min={0}
        max={endFrame(length)}
        value={frame}
        aria-label="Position"
        onValueChange={(v) => {
          const f = typeof v === 'number' ? v : v[0];
          setFrame(f);
          player?.seekTo(f);
        }}
      />
      {/* Shorter stories leave animations out rather than play faster. */}
      <button
        type="button"
        className="pill min-w-[52px] px-2.5 tabular-nums"
        aria-label={`Story length ${length} seconds: ${LENGTH_HINT[length]}. Change length`}
        title={LENGTH_HINT[length]}
        onClick={() => onLength(STORY_LENGTHS[(STORY_LENGTHS.indexOf(length) + 1) % STORY_LENGTHS.length])}
      >
        {length}s
      </button>
    </>
  );
}
