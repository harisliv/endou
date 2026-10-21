import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Player, Thumbnail, type PlayerRef } from '@remotion/player';
import { buildStoryMap, type AreaLevel, type StoryMap } from './map/buildMap';
import { endFrame, FPS, HEIGHT, pacing, STORY_LENGTHS, WIDTH, type StoryLength } from './story/timeline';
import { canShareFile, checkExportSupport, downloadFile, renderStory, renderStoryStill, shareFile, toMp4File, toPngFile } from './export/exportVideo';
import { formatClock, formatDistance } from './story/format';
import { legActivity, type Activity } from './model';
import { buildActivity } from './strava/group';
import { StravaPanel, useStravaMe, type Picked } from './strava/StravaPanel';
import { AccountPanel, initials } from './AccountPanel';
import { LapStory, type LapStoryProps } from './story/LapStory';
import type { LapScene } from './story/lapTimeline';
import { SplitsStory, SPLITS_LABEL_BOX, SPLITS_ROUTE_BOX, type SplitsStoryProps } from './story/SplitsStory';
import { PiecesStory, type PiecesStoryProps } from './story/PiecesStory';
import { PIECES_ROUTE_BOX } from './story/piecesLayout';
import { splitUnit, type SplitBy } from './splits';
import { mapColors, themeFor, THEMES, type Theme, type ThemeFamily } from './story/themes';
import { loadThemeFonts } from './story/fonts';
import { ThemeGallery } from './ThemeGallery';
import { DEFAULT_MAX_HR, HR_ZONE_COLORS } from './hrZones';

type Story = { kind: 'laps'; props: LapStoryProps } | { kind: 'splits'; props: SplitsStoryProps } | { kind: 'pieces'; props: PiecesStoryProps };

/** What Export makes: the 30-second video, or a still of its closing card. */
type Format = 'video' | 'image';

/** Legs a route story can show: any sport with a GPS track. */
function routeLegs(activity: Activity): number[] {
  return activity.legs.flatMap((l, i) => {
    if (l.kind === 'transition') return [];
    const gps = activity.points.slice(l.firstPoint, l.lastPoint).some((p) => p.lat !== null);
    return gps ? [i] : [];
  });
}

/** The lap views a single-sport activity can switch to. */
function lapScenesFor(activity: Activity): LapScene[] {
  if (activity.legs.length !== 1) return [];
  const kind = activity.legs[0].kind;
  return kind === 'run' ? ['track', 'treadmill'] : kind === 'swim' ? ['pool'] : kind === 'bike' ? ['indoor'] : [];
}

/** The lap view the source says the activity happened in, if any. */
function hintedScene(activity: Activity): LapScene | null {
  const h = activity.hints;
  return h.pool ? 'pool' : h.indoor ? 'indoor' : h.treadmill ? 'treadmill' : null;
}

/** What the story shows: the GPS route, or one of the lap views. */
type View = 'route' | LapScene;

const VIEW_LABEL: Record<View, string> = { route: 'Route', track: 'Laps on a track', treadmill: 'Treadmill', pool: 'Pool', indoor: 'Indoor ride' };
const SCENE_FAMILY: Record<LapScene, ThemeFamily> = { track: 'track', treadmill: 'treadmill', pool: 'pool', indoor: 'indoor' };
const FAMILY_LABEL: Record<ThemeFamily, string> = {
  run: 'Run',
  bike: 'Ride',
  swim: 'Swim',
  track: 'Track',
  treadmill: 'Treadmill',
  indoor: 'Indoor ride',
  pool: 'Pool',
};

const MAX_HR_KEY = 'endou.maxHr';
function savedMaxHr(): number | null {
  try {
    const v = Number(localStorage.getItem(MAX_HR_KEY));
    return v >= 100 && v <= 240 ? v : null;
  } catch {
    return null;
  }
}

const THEME_KEY = 'endou.themes';
function savedThemes(): Partial<Record<ThemeFamily, string>> {
  try {
    return JSON.parse(localStorage.getItem(THEME_KEY) ?? '{}');
  } catch {
    return {};
  }
}

const LENGTH_KEY = 'endou.length';
function savedLength(): StoryLength {
  try {
    const v = Number(localStorage.getItem(LENGTH_KEY));
    return STORY_LENGTHS.find((l) => l === v) ?? 30;
  } catch {
    return 30;
  }
}

/** What each story length leaves in, for the length button's label. */
const LENGTH_HINT: Record<StoryLength, string> = {
  30: 'everything plays out',
  20: 'splits and laps land one by one',
  15: 'the finished route, then the totals',
  10: 'just the totals',
  5: 'the closing card fading in',
};

type ExportState =
  | { kind: 'idle' }
  | { kind: 'rendering'; progress: number }
  | { kind: 'ready'; file: File }
  | { kind: 'done'; message: string }
  | { kind: 'error'; message: string };

/** Browse: the activity list over the dimmed story. Story: the story itself, with its controls. */
type Mode = 'browse' | 'story';

/** Until the athlete picks an activity, a made-up run plays behind the list (no Strava calls). */
const SAMPLE_KEY = 'sample';
async function loadSample(): Promise<Picked> {
  const demo = await import('./strava/demo');
  const { activities } = await demo.demoActivities();
  const summary = activities.find((a) => a.name === 'Morning Run') ?? activities[0];
  const streams = await demo.demoStreams(summary.id);
  return { activity: buildActivity([{ summary, streams }]), name: 'endou-sample', title: 'Sample story', ids: [] };
}

export function App() {
  const [activity, setActivity] = useState<Activity | null>(null);
  const [fileName, setFileName] = useState('');
  const [loading, setLoading] = useState(false);
  const [map, setMap] = useState<StoryMap | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [areaLevel, setAreaLevel] = useState<AreaLevel>('city');
  const [trimMeters, setTrimMeters] = useState(200);
  const [showHr, setShowHr] = useState(true);
  /** The athlete's max heart rate for the zone colours; null until they set one. */
  const [maxHrSetting, setMaxHrSetting] = useState(savedMaxHr);
  const [exportState, setExportState] = useState<ExportState>({ kind: 'idle' });
  const [length, setLength] = useState(savedLength);
  const [format, setFormat] = useState<Format>('video');
  const [view, setView] = useState<View>('route');
  const [poolLength, setPoolLength] = useState(25);
  /** Leg shown as a route story, or null when the activity has none. */
  const [routeLeg, setRouteLeg] = useState<number | null>(null);
  const [splitBy, setSplitBy] = useState<SplitBy>('distance');
  const [themeIds, setThemeIds] = useState(savedThemes);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [player, setPlayer] = useState<PlayerRef | null>(null);
  const [playing, setPlaying] = useState(true);
  /** Controls fade out while the story plays untouched, so the whole frame shows. */
  const [awake, setAwake] = useState(true);
  const sleepRef = useRef<number | undefined>(undefined);
  const abortRef = useRef<AbortController | null>(null);
  const pickRef = useRef<string | null>(null);
  const [mode, setMode] = useState<Mode>('browse');
  const [accountOpen, setAccountOpen] = useState(false);
  const closeAccount = useCallback(() => setAccountOpen(false), []);
  const [me, setMe] = useStravaMe();
  const connected = !!(me?.configured && me.connected);
  /** Shown on the connect screen after Disconnect. */
  const [notice, setNotice] = useState<string | null>(null);
  /** The story's title and Strava ids; ids are empty for the sample. */
  const [picked, setPicked] = useState<{ key: string; title: string; ids: number[] } | null>(null);
  const sample = picked?.key === SAMPLE_KEY;

  const showActivity = useCallback((key: string, p: Picked) => {
    const a = p.activity;
    setError(null);
    setMap(null);
    setExportState({ kind: 'idle' });
    setActivity(a);
    setFileName(p.name);
    setPicked({ key, title: p.title, ids: p.ids });
    const legs = routeLegs(a);
    // A race opens on its first leg out of the water: open-water GPS is the least flattering track.
    setRouteLeg(legs.find((i) => a.legs[i].kind !== 'swim') ?? legs[0] ?? null);
    // Indoor and pool sessions open in their venue; without a GPS track a lap view is the only story.
    setView(hintedScene(a) ?? (legs.length ? 'route' : (lapScenesFor(a)[0] ?? 'route')));
    setPoolLength(25);
  }, []);

  const onPick = useCallback(
    (key: string, load: Promise<Picked>) => {
      pickRef.current = key;
      setLoading(true);
      setError(null);
      // A tapped activity opens its story straight away; the sample only plays behind the list.
      if (key !== SAMPLE_KEY) setMode('story');
      load
        .then((p) => {
          if (pickRef.current === key) showActivity(key, p);
        })
        .catch((e) => {
          if (pickRef.current === key) setError(e instanceof Error ? e.message : String(e));
        })
        .finally(() => {
          if (pickRef.current === key) setLoading(false);
        });
    },
    [showActivity],
  );

  // Signed out (or just disconnected): the athlete's story goes, the sample plays behind the start screen.
  // Until an activity is picked, the sample plays behind the list too.
  useEffect(() => {
    if (!me) return;
    if (!connected) {
      setMode('browse');
      setActivity(null);
      setPicked(null);
    }
    if (!connected || !pickRef.current) onPick(SAMPLE_KEY, loadSample());
  }, [me, connected, onPick]);

  const lapScenes = activity ? lapScenesFor(activity) : [];
  const activeScene = view !== 'route' && lapScenes.includes(view) ? view : null;
  const legsWithRoutes = useMemo(() => (activity ? routeLegs(activity) : []), [activity]);
  const showRoute = !activeScene && routeLeg !== null;
  // A multisport route story covers one leg, as an activity of its own.
  const routeActivity = useMemo(
    () => (activity && showRoute ? (activity.legs.length > 1 ? legActivity(activity, routeLeg!) : activity) : null),
    [activity, showRoute, routeLeg],
  );

  const family: ThemeFamily | null = activeScene
    ? SCENE_FAMILY[activeScene]
    : routeActivity
      ? (({ bike: 'bike', swim: 'swim' }) as Record<string, ThemeFamily>)[routeActivity.legs[0].kind] ?? 'run'
      : null;
  const theme = family ? themeFor(family, themeIds[family]) : null;
  const usePieces = theme?.layout !== 'map';
  /** Basemap colours only matter for map themes; pieces themes share one map build. */
  const mapPalette = !usePieces && theme ? JSON.stringify(mapColors(theme)) : '';

  const setTheme = (t: Theme) => {
    setThemeIds((ids) => {
      const next = { ...ids, [t.family]: t.id };
      try {
        localStorage.setItem(THEME_KEY, JSON.stringify(next));
      } catch {
        // Private mode: the choice just isn't remembered.
      }
      return next;
    });
  };

  useEffect(() => {
    if (theme) loadThemeFonts(theme).catch(() => {});
  }, [theme]);

  useEffect(() => {
    // The lap views draw their own venue; no map needed.
    if (!routeActivity) {
      setStatus(null);
      return;
    }
    let cancelled = false;
    setMap(null);
    setStatus('Drawing map…');
    buildStoryMap(routeActivity, {
      width: WIDTH,
      height: HEIGHT,
      routeBox: usePieces ? PIECES_ROUTE_BOX : SPLITS_ROUTE_BOX,
      labelBox: SPLITS_LABEL_BOX,
      areaLevel,
      trimMeters,
      basemap: !usePieces,
      colors: mapPalette ? JSON.parse(mapPalette) : undefined,
    })
      .then((m) => {
        if (cancelled) return;
        setMap(m);
        setStatus(null);
      })
      .catch((e) => {
        if (cancelled) return;
        setStatus(null);
        setError(`Map failed: ${e instanceof Error ? e.message : String(e)}`);
      });
    return () => {
      cancelled = true;
    };
  }, [routeActivity, areaLevel, trimMeters, usePieces, mapPalette]);

  const changeLength = (l: StoryLength) => {
    setLength(l);
    try {
      localStorage.setItem(LENGTH_KEY, String(l));
    } catch {
      // Private mode: the choice just isn't remembered.
    }
  };

  // Zones need the athlete's max heart rate; until they enter it, never assume one below what this activity reached.
  const maxHr = maxHrSetting ?? Math.max(DEFAULT_MAX_HR, activity?.maxHr ?? 0);
  const changeMaxHr = (v: number) => {
    if (!(v >= 100 && v <= 240)) return;
    setMaxHrSetting(v);
    try {
      localStorage.setItem(MAX_HR_KEY, String(v));
    } catch {
      // Private mode: the value just isn't remembered.
    }
  };

  const story: Story | null = useMemo(() => {
    if (!activity || !theme) return null;
    if (activeScene) return { kind: 'laps', props: { activity, scene: activeScene, poolLength, showHr, theme, maxHr, length } };
    if (!routeActivity || !map) return null;
    const props = { activity: routeActivity, map, splitBy, showHr, theme, maxHr, length };
    return usePieces ? { kind: 'pieces', props } : { kind: 'splits', props };
  }, [activity, routeActivity, activeScene, map, poolLength, showHr, splitBy, usePieces, theme, maxHr, length]);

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
      const file = format === 'image' ? await exportImage(story, ac.signal) : await exportVideo(story, ac.signal);
      // Sharing needs a fresh tap, so phones get a Share button instead of sharing here.
      if (canShareFile(file)) {
        setExportState({ kind: 'ready', file });
      } else {
        downloadFile(file);
        const size = format === 'image' ? `${Math.round(file.size / 1e3)} KB PNG` : `${(file.size / 1e6).toFixed(1)} MB MP4`;
        setExportState({ kind: 'done', message: `Saved ${size}.` });
      }
    } catch (e) {
      if (ac.signal.aborted) setExportState({ kind: 'idle' });
      else setExportState({ kind: 'error', message: e instanceof Error ? e.message : String(e) });
    }
  };

  const exportVideo = async (story: Story, signal: AbortSignal) => {
    const onProgress = (p: number) => setExportState({ kind: 'rendering', progress: p });
    const frames = pacing(story.props.length).durationFrames;
    const blob =
      story.kind === 'splits'
        ? await renderStory(SplitsStory, story.props, frames, onProgress, signal)
        : story.kind === 'pieces'
          ? await renderStory(PiecesStory, story.props, frames, onProgress, signal)
          : await renderStory(LapStory, story.props, frames, onProgress, signal);
    return toMp4File(blob, `${fileName || 'story'}.mp4`);
  };

  const exportImage = async (story: Story, signal: AbortSignal) => {
    const end = endFrame(story.props.length);
    const blob =
      story.kind === 'splits'
        ? await renderStoryStill(SplitsStory, story.props, end, signal)
        : story.kind === 'pieces'
          ? await renderStoryStill(PiecesStory, story.props, end, signal)
          : await renderStoryStill(LapStory, story.props, end, signal);
    return toPngFile(blob, `${fileName || 'story'}.png`);
  };

  const onShare = async (file: File) => {
    const how = await shareFile(file);
    if (how === 'shared') setExportState({ kind: 'done', message: 'Shared.' });
    else if (how === 'failed') {
      downloadFile(file);
      setExportState({ kind: 'done', message: `Sharing isn't available here, so the ${file.type === 'image/png' ? 'PNG' : 'MP4'} was saved instead.` });
    }
  };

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

  const wake = useCallback(() => {
    setAwake(true);
    window.clearTimeout(sleepRef.current);
    sleepRef.current = window.setTimeout(() => setAwake(false), 2800);
  }, []);
  useEffect(() => wake(), [story, wake]);

  // A rendered video goes stale as soon as the story settings change.
  useEffect(() => {
    setExportState((s) => (s.kind === 'ready' || s.kind === 'done' ? { kind: 'idle' } : s));
  }, [story, format]);

  const rendering = exportState.kind === 'rendering';
  const asleep = mode === 'story' && !awake && !!story && format === 'video' && playing && !optionsOpen && exportState.kind === 'idle' && !error;

  return (
    // One phone screen holds the whole app; on bigger screens it sits in a phone frame (styles.css).
    <div className="device">
      <div className="screen" id="screen">
        {/* The story always plays: dimmed behind the activity list, or full with its controls in story mode. */}
        <section className={`stage ${mode} ${asleep ? 'asleep' : ''}`} aria-hidden={mode === 'browse' || undefined} onPointerDown={wake} onPointerMove={wake}>
          <div className="video">
            {story ? (
              <StoryPlayer story={story} format={format} onRef={setPlayer} />
            ) : (
              mode === 'story' && (
                <div className="placeholder">
                  {loading ? <span className="spinner" aria-label="Loading" /> : null}
                  <span>{loading ? 'Getting your activity…' : status ?? 'No story for this activity yet.'}</span>
                </div>
              )
            )}
          </div>

          {mode === 'story' && (
            <>
              {/* While the controls are hidden, the first tap only brings them back. */}
              {asleep && <button type="button" className="wake" aria-label="Show controls" onClick={wake} />}

              <div className="overlay top">
                <button
                  type="button"
                  className="pill icon back"
                  aria-label="Back to activities"
                  onClick={() => {
                    setOptionsOpen(false);
                    setMode('browse');
                  }}
                >
                  <Icon name="prev" />
                </button>
                {theme && family && <ThemePicker family={family} theme={theme} onChange={setTheme} disabled={rendering} />}
                {activity && (
                  <button
                    type="button"
                    className={`pill icon ${optionsOpen ? 'on' : ''}`}
                    aria-expanded={optionsOpen}
                    aria-label="Story options"
                    onClick={() => setOptionsOpen((o) => !o)}
                  >
                    <Icon name="sliders" />
                  </button>
                )}
              </div>

              {activity && optionsOpen && (
                <div className="sheet" role="dialog" aria-label="Story options">
                  <div className="sheet-head">
                    <Summary activity={activity} />
                    {/* Strava's brand guidelines want the link back spelled out; the list only has room for the icon. */}
                    {picked && picked.ids.length > 0 && (
                      <span className="view-on-strava">
                        {picked.ids.map((id, i) => (
                          <a key={id} href={`https://www.strava.com/activities/${id}`} target="_blank" rel="noreferrer">
                            View on Strava{picked.ids.length > 1 ? ` (${activity.legs.filter((l) => l.kind !== 'transition')[i]?.label.toLowerCase() ?? i + 1})` : ''}
                          </a>
                        ))}
                      </span>
                    )}
                    <button type="button" className="pill" onClick={() => setOptionsOpen(false)}>
                      Done
                    </button>
                  </div>
                  {lapScenes.length + (legsWithRoutes.length ? 1 : 0) > 1 && (
                    <label>
                      View
                      <select value={activeScene ?? 'route'} onChange={(e) => setView(e.target.value as View)}>
                        {legsWithRoutes.length > 0 && <option value="route">{VIEW_LABEL.route}</option>}
                        {lapScenes.map((s) => (
                          <option key={s} value={s}>
                            {VIEW_LABEL[s]}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {activeScene === 'pool' && (
                    <label>
                      Pool length
                      <select value={poolLength} onChange={(e) => setPoolLength(Number(e.target.value))}>
                        {[25, 50, 22.86, 33.33].includes(poolLength) ? null : <option value={poolLength}>{Math.round(poolLength)} m</option>}
                        <option value={25}>25 m</option>
                        <option value={50}>50 m</option>
                        <option value={22.86}>25 yd</option>
                        <option value={33.33}>33⅓ m</option>
                      </select>
                    </label>
                  )}
                  {showRoute && legsWithRoutes.length > 1 && (
                    <label>
                      Leg
                      <select value={routeLeg ?? ''} onChange={(e) => setRouteLeg(Number(e.target.value))}>
                        {legsWithRoutes.map((li) => (
                          <option key={li} value={li}>
                            {activity.legs[li].label.charAt(0) + activity.legs[li].label.slice(1).toLowerCase()}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {showRoute && routeActivity && routeActivity.laps.length > 1 && (
                    <label>
                      Split by
                      <select value={splitBy} onChange={(e) => setSplitBy(e.target.value as SplitBy)}>
                        <option value="distance">{splitUnit(routeActivity.legs[0]) === 5000 ? 'Every 5 km' : 'Every km'}</option>
                        <option value="laps">Watch laps ({routeActivity.laps.length})</option>
                      </select>
                    </label>
                  )}
                  {showRoute && (
                    <>
                      <label>
                        Place name
                        <select value={areaLevel} onChange={(e) => setAreaLevel(e.target.value as AreaLevel)}>
                          <option value="city">City</option>
                          <option value="neighbourhood">Neighbourhood</option>
                          <option value="hidden">Hidden</option>
                        </select>
                      </label>
                      <label>
                        Hide start and end
                        <select value={trimMeters} onChange={(e) => setTrimMeters(Number(e.target.value))}>
                          <option value={0}>Off</option>
                          <option value={200}>200 m</option>
                          <option value={500}>500 m</option>
                          <option value={1000}>1 km</option>
                        </select>
                      </label>
                    </>
                  )}
                  <label className="check">
                    <input type="checkbox" checked={showHr} onChange={(e) => setShowHr(e.target.checked)} />
                    Show heart rate
                  </label>
                  {showHr && (
                    <label>
                      <span className="label-stack">
                        Max heart rate
                        <span className="zones" aria-hidden="true">
                          {HR_ZONE_COLORS.map((c) => (
                            <i key={c} style={{ background: c }} />
                          ))}
                        </span>
                      </span>
                      <input
                        key={maxHr}
                        className="num"
                        type="number"
                        inputMode="numeric"
                        min={100}
                        max={240}
                        defaultValue={maxHr}
                        aria-label="Max heart rate for zone colours"
                        onBlur={(e) => changeMaxHr(Number(e.target.value))}
                        onKeyDown={(e) => e.key === 'Enter' && changeMaxHr(Number(e.currentTarget.value))}
                      />
                    </label>
                  )}
                  {activeScene && (
                    <p className="status hint">
                      {activity.laps.length > 1 ? `${activity.laps.length} laps from your watch.` : 'No laps were recorded, so the whole activity is shown as one lap.'}
                    </p>
                  )}
                </div>
              )}

              {(error || (story && status)) && <div className="toast error">{error ?? status}</div>}

              {story && (
                <div className="overlay bottom">
                  {exportState.kind === 'rendering' ? (
                    <div className="bar">
                      <progress value={exportState.progress} max={1} />
                      <span className="pct">{Math.round(exportState.progress * 100)}%</span>
                      <button type="button" className="pill" onClick={() => abortRef.current?.abort()}>
                        Cancel
                      </button>
                    </div>
                  ) : exportState.kind === 'ready' ? (
                    <div className="bar">
                      <button type="button" className="pill primary grow" onClick={() => onShare(exportState.file)}>
                        Share to Instagram
                      </button>
                      <button type="button" className="pill" onClick={() => downloadFile(exportState.file)}>
                        Save
                      </button>
                    </div>
                  ) : (
                    <>
                      <FormatToggle format={format} onChange={setFormat} />
                      <div className="bar">
                        {format === 'video' && <Transport player={player} playing={playing} length={length} onLength={changeLength} />}
                        <button type="button" className={`pill primary ${format === 'image' ? 'grow' : ''}`} onClick={onExport}>
                          {format === 'image' ? 'Export image' : 'Export'}
                        </button>
                      </div>
                    </>
                  )}
                  {exportState.kind === 'ready' && (
                    <p className="note">{exportState.file.type === 'image/png' ? 'Image' : 'Video'} ready. Pick Instagram, then Story.</p>
                  )}
                  {exportState.kind === 'done' && <p className="note">{exportState.message}</p>}
                  {exportState.kind === 'error' && <p className="note error">Export failed: {exportState.message}</p>}
                </div>
              )}
            </>
          )}
        </section>

        <div className="browse-layer" hidden={mode !== 'browse'}>
          <header className="topbar">
            <span className="wordmark">endou</span>
            {sample && <span className="sample-chip">Sample story</span>}
            <button
              type="button"
              className={`avatar ${accountOpen ? 'on' : ''}`}
              aria-label="Account"
              aria-expanded={accountOpen}
              onClick={() => setAccountOpen((o) => !o)}
            >
              {me?.configured && me.connected ? initials(me.name) : <Icon name="user" />}
            </button>
          </header>
          <div className="browse-body">
            <StravaPanel me={me} onMe={setMe} notice={notice} onPick={onPick} />
          </div>
          {picked && !sample && (
            <button type="button" className="now-showing" onClick={() => setMode('story')}>
              <span>
                <b>{picked.title}</b>
                <small>{loading ? 'Getting your activity…' : 'Story playing behind · tap to edit'}</small>
              </span>
              <span className="pill primary">Open</span>
            </button>
          )}
        </div>

        {accountOpen && (
          <AccountPanel
            me={me}
            onClose={closeAccount}
            onDisconnected={(n) => {
              setNotice(n);
              setAccountOpen(false);
              setMe({ configured: true, connected: false });
            }}
          />
        )}
      </div>
    </div>
  );
}

const playerProps = {
  fps: FPS,
  compositionWidth: WIDTH,
  compositionHeight: HEIGHT,
  style: { width: '100%', height: '100%' },
  controls: false,
  clickToPlay: true,
  loop: true,
  autoPlay: true,
  acknowledgeRemotionLicense: true,
} as const;

/** The playing story, or for the image format just its closing card. */
function StoryPlayer({ story, format, onRef }: { story: Story; format: Format; onRef: (p: PlayerRef | null) => void }) {
  const { length } = story.props;
  const durationInFrames = pacing(length).durationFrames;
  if (format === 'image') {
    const still = { ...stillProps, durationInFrames, frameToDisplay: endFrame(length) };
    if (story.kind === 'splits') return <Thumbnail component={SplitsStory} inputProps={story.props} {...still} />;
    if (story.kind === 'pieces') return <Thumbnail component={PiecesStory} inputProps={story.props} {...still} />;
    return <Thumbnail component={LapStory} inputProps={story.props} {...still} />;
  }
  // A new length starts the story again from the top.
  const player = { ...playerProps, durationInFrames };
  if (story.kind === 'splits') return <Player key={length} ref={onRef} component={SplitsStory} inputProps={story.props} {...player} />;
  if (story.kind === 'pieces') return <Player key={length} ref={onRef} component={PiecesStory} inputProps={story.props} {...player} />;
  return <Player key={length} ref={onRef} component={LapStory} inputProps={story.props} {...player} />;
}

const stillProps = {
  fps: FPS,
  compositionWidth: WIDTH,
  compositionHeight: HEIGHT,
  style: { width: '100%', height: '100%' },
} as const;

/** Video or image: what the preview shows and what Export makes. */
function FormatToggle({ format, onChange }: { format: Format; onChange: (f: Format) => void }) {
  return (
    <div className="format-toggle" role="radiogroup" aria-label="Export as">
      {(['video', 'image'] as const).map((f) => (
        <button key={f} type="button" role="radio" aria-checked={format === f} className={format === f ? 'on' : ''} onClick={() => onChange(f)}>
          {f === 'video' ? 'Video' : 'Image'}
        </button>
      ))}
    </div>
  );
}

/** The theme name opens the full-screen gallery; the arrows flick through themes while the story plays. */
function ThemePicker({ family, theme, onChange, disabled }: { family: ThemeFamily; theme: Theme; onChange: (t: Theme) => void; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const list = THEMES[family];
  const i = list.findIndex((t) => t.id === theme.id);
  const step = (d: number) => onChange(list[(i + d + list.length) % list.length]);
  return (
    <div className="theme-picker">
      <button type="button" className="pill icon" aria-label="Previous theme" disabled={disabled} onClick={() => step(-1)}>
        <Icon name="prev" />
      </button>
      <button
        type="button"
        className="pill theme-open"
        aria-haspopup="dialog"
        aria-label={`${FAMILY_LABEL[family]} theme: ${theme.name}. Show all themes`}
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        <span>{theme.name}</span>
      </button>
      <button type="button" className="pill icon" aria-label="Next theme" disabled={disabled} onClick={() => step(1)}>
        <Icon name="next" />
      </button>
      {open && <ThemeGallery family={family} label={FAMILY_LABEL[family]} theme={theme} onPick={onChange} onClose={close} />}
    </div>
  );
}

/** Play/pause, a scrubber and the story length, laid over the bottom of the video. */
function Transport({ player, playing, length, onLength }: { player: PlayerRef | null; playing: boolean; length: StoryLength; onLength: (l: StoryLength) => void }) {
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
      <button type="button" className="pill icon" aria-label={playing ? 'Pause' : 'Play'} onClick={() => player?.toggle()}>
        <Icon name={playing ? 'pause' : 'play'} />
      </button>
      <input
        className="scrub"
        type="range"
        min={0}
        max={endFrame(length)}
        value={frame}
        aria-label="Position"
        onChange={(e) => {
          const f = Number(e.target.value);
          setFrame(f);
          player?.seekTo(f);
        }}
      />
      {/* Shorter stories leave animations out rather than play faster. */}
      <button
        type="button"
        className="pill length"
        aria-label={`Story length ${length} seconds: ${LENGTH_HINT[length]}. Change length`}
        title={LENGTH_HINT[length]}
        onClick={() => onLength(STORY_LENGTHS[(STORY_LENGTHS.indexOf(length) + 1) % STORY_LENGTHS.length])}
      >
        {length}s
      </button>
    </>
  );
}

const ICONS = {
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20c1.5-4 4.5-6 8-6s6.5 2 8 6',
  prev: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  play: 'M7 4.5v15l13-7.5z',
  pause: 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z',
  sliders: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
} as const;

/** Inline icons: text glyphs like ▶ turn into emoji on iOS. */
function Icon({ name }: { name: keyof typeof ICONS }) {
  const filled = name === 'play' || name === 'pause';
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill={filled ? 'currentColor' : 'none'} stroke={filled ? 'none' : 'currentColor'} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
      <path d={ICONS[name]} />
    </svg>
  );
}

function Summary({ activity }: { activity: Activity }) {
  const d = formatDistance(activity.distance);
  return (
    <div className="summary">
      {activity.legs.length > 1 ? activity.legs.filter((l) => l.kind !== 'transition').map((l) => l.label).join(' → ') : activity.legs[0]?.label}
      <small>
        {new Date(activity.startTime).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })} · {formatClock(activity.duration, true)} · {d.value} {d.unit}
      </small>
    </div>
  );
}
