// The story stage: the story fills the screen at 9:16 with its controls laid over it. In browse mode
// it keeps playing, dimmed, behind the activity list; in story mode the controls fade while it plays untouched.

import type { PlayerRef } from '@remotion/player';
import { endFrame, FPS, STORY_LENGTHS, type StoryLength } from '@endou/core/story/timeline';
import { checkExportSupport, canShareFile, downloadFile, shareFile } from '@endou/story/export/exportVideo';
import { isNativeApp } from '../lib/native/plugin';
import { shareInApp } from '../lib/native/share';
import { loadThemeFonts } from '@endou/story/story/fonts';
import { exportStory, StoryPreview, totalsFrame, type Format } from '@endou/story/story/Story';
import { useCallback, useEffect, useRef, useState, ViewTransition } from 'react';
import { Toggle, ToggleGroup } from '@/components/animate-ui/components/base/toggle-group';
import { Progress } from '@/components/ui/progress';
import { Slider } from '@/components/ui/slider';
import type { Picked } from './feed';
import { Icon } from './icons';
import { lapsLand, OptionsSheet } from './OptionsSheet';
import { PhotosSheet } from './PhotosSheet';
import { usePremium } from './premium';
import { LENGTH_HINT, StoryWizard, type Flow } from './StoryWizard';
import { ThemePicker } from './ThemeGallery';
import type { PhotosState } from './usePhotos';
import type { StoryState } from './useStory';
import type { Workout } from './useWorkout';

type ExportState =
  | { kind: 'idle' }
  | { kind: 'rendering'; progress: number }
  | { kind: 'ready'; file: File }
  | { kind: 'done'; message: string }
  | { kind: 'error'; message: string };

export function Stage({
  mode,
  picked,
  loading,
  error,
  s,
  workout,
  photos,
  onBack,
}: {
  mode: 'browse' | 'story';
  picked: Picked | null;
  loading: boolean;
  error: string | null;
  s: StoryState;
  workout: Workout;
  photos: PhotosState;
  onBack: () => void;
}) {
  const { story, theme, family } = s;
  const premium = usePremium();
  const [format, setFormat] = useState<Format>('video');
  const [player, setPlayer] = useState<PlayerRef | null>(null);
  const [playing, setPlaying] = useState(true);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [photosOpen, setPhotosOpen] = useState(false);
  const [wizard, setWizard] = useState<{ flow: Flow; open: boolean }>({ flow: 'setup', open: false });
  const openWizard = (flow: Flow) => {
    setOptionsOpen(false);
    setWizard({ flow, open: true });
  };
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

  // A new effect plays straight away: a lap effect from the top, a totals effect from just before the totals card.
  const effects = story?.props.effects;
  const lastEffects = useRef(effects);
  useEffect(() => {
    const was = lastEffects.current;
    lastEffects.current = effects;
    if (!player || !story || !was || !effects || format !== 'video') return;
    if (was.laps === effects.laps && was.totals === effects.totals) return;
    const from = was.laps !== effects.laps ? 0 : Math.max(0, totalsFrame(story) - FPS);
    // Seeking a playing player leaves it set to resume, which would undo the next Pause tap.
    player.pause();
    player.seekTo(from);
    player.play();
  }, [effects?.laps, effects?.totals]);

  // New photos play once their sheet is out of the way, from just before they arrive.
  const shown = story?.props.photos;
  const lastShown = useRef(shown);
  useEffect(() => {
    if (photosOpen) return;
    const was = lastShown.current;
    lastShown.current = shown;
    if (!player || !story || !shown || was === shown || format !== 'video') return;
    player.pause();
    player.seekTo(Math.max(0, totalsFrame(story) - FPS));
    player.play();
  }, [shown, photosOpen]);

  // A rendered file goes stale as soon as the story settings change.
  useEffect(() => {
    setExportState((e) => (e.kind === 'ready' || e.kind === 'done' ? { kind: 'idle' } : e));
  }, [story, format]);

  // Another activity drops the photos chosen for this one, so their sheet closes with it.
  useEffect(() => setPhotosOpen(false), [picked?.key]);

  // Leaving the story closes the sheets.
  useEffect(() => {
    if (mode !== 'browse') return;
    setOptionsOpen(false);
    setPhotosOpen(false);
    setWizard((w) => ({ ...w, open: false }));
  }, [mode]);

  // A new story opens the wizard once per visit: on its favorites when several fit, set up from scratch when none
  // does. One that fits is already applied, so only laps the athlete hasn't confirmed yet still need the wizard.
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (mode !== 'story' || !picked || picked.ids.length === 0 || !s.activity || workout.labels === undefined) return;
    if (handled.current === picked.key) return;
    handled.current = picked.key;
    const lapsToConfirm = picked.activity.laps.length > 1 && workout.labels === null;
    if (s.matches.length !== 1) setWizard({ flow: s.matches.length > 1 ? 'choose' : 'setup', open: true });
    else if (lapsToConfirm) setWizard({ flow: 'workout', open: true });
  }, [mode, picked, s.activity, s.matches, workout.labels]);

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
      if (isNativeApp() || canShareFile(file)) {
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
    // The apps hand the file to the native share sheet (Save Video, Instagram…); the website to navigator.share.
    const how = isNativeApp() ? await shareInApp(file) : await shareFile(file);
    if (how === 'shared') setExportState({ kind: 'done', message: 'Shared.' });
    // A web view can't download a file, so the app keeps its Share button.
    else if (how === 'failed' && isNativeApp())
      setExportState({ kind: 'error', message: 'Could not open the share sheet. Try again.' });
    else if (how === 'failed') {
      downloadFile(file);
      setExportState({
        kind: 'done',
        message: `Sharing isn't available here, so the ${file.type === 'image/png' ? 'PNG' : 'MP4'} was saved instead.`,
      });
    }
  };

  const rendering = exportState.kind === 'rendering';
  const locked = premium.locked({
    theme: theme && family ? { family, id: theme.id } : null,
    // The laps effect only plays where the route pieces land one by one (AnimationRows in OptionsSheet).
    effects: { laps: lapsLand(s) ? s.effects.laps : '', totals: s.effects.totals },
    format,
    length: story?.props.length,
  });
  const status = error ?? s.mapError;
  const asleep =
    mode === 'story' &&
    !awake &&
    !!story &&
    format === 'video' &&
    playing &&
    !optionsOpen &&
    !photosOpen &&
    !wizard.open &&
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
                <Icon name="home" />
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

            {/* The favorite the story follows; tapping it picks another or starts over. */}
            {s.favorite && !status && (
              <button
                type="button"
                className="pointer-events-auto pill absolute top-[calc(58px+env(safe-area-inset-top))] left-1/2 h-8 max-w-[calc(100%-20px)] -translate-x-1/2 gap-1.5 px-3 text-[13px] transition-opacity duration-300"
                style={{ opacity: asleep ? 0 : 1 }}
                aria-label={`Using favorite ${s.favorite.name}. Change`}
                onClick={() => openWizard('choose')}
              >
                <Icon name="star" className="size-3.5 flex-none text-swim" />
                <span className="truncate">{s.favorite.name}</span>
                <span className="text-white/60">· Change</span>
              </button>
            )}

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
                      {picked && (
                        <button
                          type="button"
                          className={`pill flex-none gap-1.5 px-3 aria-expanded:bg-white/90 aria-expanded:text-background ${format === 'image' ? 'h-11 text-[15px]' : ''}`}
                          aria-expanded={photosOpen}
                          aria-label={photos.chosen.length ? `Photos, ${photos.chosen.length} chosen` : 'Photos'}
                          onClick={() => setPhotosOpen(true)}
                        >
                          {/* Beside the transport on the narrowest phones, the word gives its room to the slider. */}
                          {format === 'video' ? (
                            <>
                              <Icon name="photo" className="size-[18px] min-[360px]:hidden" />
                              <span className="max-[359px]:hidden">Photos</span>
                            </>
                          ) : (
                            'Photos'
                          )}
                          {photos.chosen.length > 0 && (
                            <span className="flex size-[18px] items-center justify-center rounded-full bg-swim text-[11px] font-bold text-primary-foreground">
                              {photos.chosen.length}
                            </span>
                          )}
                        </button>
                      )}
                      {locked.length > 0 ? (
                        // Previewing a Premium look is free; exporting it asks for Premium (Convex's flag).
                        <button
                          type="button"
                          className={`pill border-transparent bg-[linear-gradient(135deg,#f6d365,#fda085)] font-bold text-[#1d1206] ${format === 'image' ? 'h-11 flex-1 text-[15px]' : ''}`}
                          onClick={premium.openSheet}
                        >
                          ✦ Unlock Premium
                        </button>
                      ) : (
                        <button
                          type="button"
                          className={`pill border-transparent bg-swim text-primary-foreground ${format === 'image' ? 'h-11 flex-1 text-[15px]' : ''}`}
                          onClick={onExport}
                        >
                          {format === 'image' ? 'Export image' : 'Export'}
                        </button>
                      )}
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
                onWizard={openWizard}
              />
            )}
            {picked && <PhotosSheet open={photosOpen} onOpenChange={setPhotosOpen} photos={photos} />}
            {picked && (
              <StoryWizard
                flow={wizard.flow}
                open={wizard.open}
                onOpenChange={(open) => setWizard((w) => ({ ...w, open }))}
                onFlow={(flow) => setWizard({ flow, open: true })}
                picked={picked}
                s={s}
                workout={workout}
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
