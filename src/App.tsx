import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Player } from '@remotion/player';
import { parseFit } from './fit/parseFit';
import { buildStoryMap, type AreaLevel, type StoryMap } from './map/buildMap';
import { FullBleed, FULL_BLEED_LABEL_BOX, FULL_BLEED_ROUTE_BOX, type StoryProps } from './story/FullBleed';
import { DURATION_FRAMES, FPS, HEIGHT, WIDTH } from './story/timeline';
import { canShareFile, checkExportSupport, downloadFile, renderStory, shareFile, toMp4File } from './export/exportVideo';
import { formatClock, formatDistance } from './story/format';
import type { Activity } from './model';
import { StravaPanel } from './strava/StravaPanel';
import { LapStory, type LapStoryProps } from './story/LapStory';
import type { LapScene } from './story/lapTimeline';

type Story = { kind: 'map'; props: StoryProps } | { kind: 'laps'; props: LapStoryProps };

/** The lap view a single-sport activity can switch to. */
function lapSceneFor(activity: Activity): LapScene | null {
  if (activity.legs.length !== 1) return null;
  const kind = activity.legs[0].kind;
  return kind === 'run' ? 'track' : kind === 'swim' ? 'pool' : kind === 'bike' ? 'indoor' : null;
}

const LAP_VIEW_LABEL: Record<LapScene, string> = {
  track: 'Beautify it: run my laps on a track',
  pool: 'Pool swim',
  indoor: 'Indoor: power graph and laps',
};

type ExportState =
  | { kind: 'idle' }
  | { kind: 'rendering'; progress: number }
  | { kind: 'ready'; file: File }
  | { kind: 'done'; message: string }
  | { kind: 'error'; message: string };

export function App() {
  const [activity, setActivity] = useState<Activity | null>(null);
  const [fileName, setFileName] = useState('');
  const [map, setMap] = useState<StoryMap | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [areaLevel, setAreaLevel] = useState<AreaLevel>('city');
  const [trimMeters, setTrimMeters] = useState(200);
  const [showHr, setShowHr] = useState(true);
  const [exportState, setExportState] = useState<ExportState>({ kind: 'idle' });
  const [samples, setSamples] = useState<string[]>([]);
  const [speed, setSpeed] = useState<1 | 2 | 3>(1);
  const [lapView, setLapView] = useState(false);
  const [poolLength, setPoolLength] = useState(25);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    fetch('/__samples/')
      .then((r) => (r.ok ? r.json() : []))
      .then(setSamples)
      .catch(() => setSamples([]));
  }, []);

  const showActivity = useCallback((a: Activity, name: string) => {
    setError(null);
    setMap(null);
    setExportState({ kind: 'idle' });
    setActivity(a);
    setFileName(name);
    const scene = lapSceneFor(a);
    setLapView(scene === 'pool' ? !!a.hints.pool : scene === 'indoor' ? !!a.hints.indoor : scene === 'track' ? !!a.hints.track : false);
    setPoolLength(a.hints.poolLength ?? 25);
  }, []);

  const loadBuffer = useCallback(async (buf: ArrayBuffer, name: string) => {
    setError(null);
    setMap(null);
    setActivity(null);
    setExportState({ kind: 'idle' });
    setStatus('Reading file…');
    try {
      showActivity(await parseFit(buf), name);
    } catch (e) {
      setStatus(null);
      setError(e instanceof Error ? e.message : 'Could not read this file.');
    }
  }, [showActivity]);

  const lapScene = activity ? lapSceneFor(activity) : null;
  const activeScene = lapView ? lapScene : null;

  useEffect(() => {
    // The lap views draw their own venue; no map needed.
    if (!activity || activeScene) {
      setStatus(null);
      return;
    }
    let cancelled = false;
    setStatus('Drawing map…');
    buildStoryMap(activity, {
      width: WIDTH,
      height: HEIGHT,
      routeBox: FULL_BLEED_ROUTE_BOX,
      labelBox: FULL_BLEED_LABEL_BOX,
      areaLevel,
      trimMeters,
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
  }, [activity, activeScene, areaLevel, trimMeters]);

  const story: Story | null = useMemo(() => {
    if (!activity) return null;
    if (activeScene) return { kind: 'laps', props: { activity, scene: activeScene, poolLength, showHr } };
    return map ? { kind: 'map', props: { activity, map, showHr } } : null;
  }, [activity, activeScene, map, poolLength, showHr]);

  const onExport = async () => {
    if (!story) return;
    const unsupported = await checkExportSupport();
    if (unsupported) {
      setExportState({ kind: 'error', message: unsupported });
      return;
    }
    const ac = new AbortController();
    abortRef.current = ac;
    setExportState({ kind: 'rendering', progress: 0 });
    try {
      const onProgress = (p: number) => setExportState({ kind: 'rendering', progress: p });
      const blob =
        story.kind === 'map'
          ? await renderStory(FullBleed, story.props, onProgress, ac.signal)
          : await renderStory(LapStory, story.props, onProgress, ac.signal);
      const file = toMp4File(blob, `${fileName.replace(/\.fit$/i, '') || 'story'}.mp4`);
      // Sharing needs a fresh tap, so phones get a Share button instead of sharing here.
      if (canShareFile(file)) {
        setExportState({ kind: 'ready', file });
      } else {
        downloadFile(file);
        setExportState({ kind: 'done', message: `Saved ${(file.size / 1e6).toFixed(1)} MB MP4.` });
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
      setExportState({ kind: 'done', message: `Sharing isn't available here, so the MP4 was saved instead.` });
    }
  };

  // A rendered video goes stale as soon as the story settings change.
  useEffect(() => {
    setExportState((s) => (s.kind === 'ready' || s.kind === 'done' ? { kind: 'idle' } : s));
  }, [story]);

  return (
    <div className="page">
      <header>
        <h1>Race Story</h1>
        <p>Turn a Garmin FIT file or your Strava activities into a 30-second Instagram story.</p>
      </header>

      <div className="layout">
        <section className="controls">
          <StravaPanel onActivity={showActivity} />
          <DropZone onFile={(f) => f.arrayBuffer().then((b) => loadBuffer(b, f.name))} />
          {samples.length > 0 && (
            <div className="samples">
              <span>Samples:</span>
              {samples.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() =>
                    fetch(`/__samples/${encodeURIComponent(s)}`)
                      .then((r) => r.arrayBuffer())
                      .then((b) => loadBuffer(b, s))
                  }
                >
                  {s.replace(/_ACTIVITY\.fit$/i, '')}
                </button>
              ))}
            </div>
          )}

          {error && <p className="error">{error}</p>}
          {status && <p className="status">{status}</p>}

          {activity && <Summary activity={activity} />}

          {activity && (
            <fieldset>
              <legend>Options</legend>
              {lapScene && (
                <>
                  <label className="check">
                    <input type="checkbox" checked={lapView} onChange={(e) => setLapView(e.target.checked)} />
                    {LAP_VIEW_LABEL[lapScene]}
                  </label>
                  {lapView && (
                    <p className="status hint">
                      {activity.laps.length > 1
                        ? `${activity.laps.length} laps from your watch.`
                        : 'No laps were recorded, so the whole activity is shown as one lap.'}
                    </p>
                  )}
                  {lapView && lapScene === 'pool' && (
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
                </>
              )}
              {!activeScene && (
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
                    Hide start and end of route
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
            </fieldset>
          )}

          {story && (
            <div className="export">
              {exportState.kind === 'rendering' ? (
                <>
                  <progress value={exportState.progress} max={1} />
                  <span>{Math.round(exportState.progress * 100)}%</span>
                  <button type="button" onClick={() => abortRef.current?.abort()}>
                    Cancel
                  </button>
                </>
              ) : exportState.kind === 'ready' ? (
                <>
                  <button type="button" className="primary" onClick={() => onShare(exportState.file)}>
                    Share to Instagram
                  </button>
                  <button type="button" onClick={() => downloadFile(exportState.file)}>
                    Save MP4
                  </button>
                </>
              ) : (
                <button type="button" className="primary" onClick={onExport}>
                  Export MP4
                </button>
              )}
              {exportState.kind === 'ready' && <p className="status">Video ready. Pick Instagram, then Story.</p>}
              {exportState.kind === 'done' && <p className="status">{exportState.message}</p>}
              {exportState.kind === 'error' && <p className="error">Export failed: {exportState.message}</p>}
            </div>
          )}
        </section>

        <section className="preview">
          {story ? (
            story.kind === 'map' ? (
              <Player component={FullBleed} inputProps={story.props} {...playerProps} playbackRate={speed} />
            ) : (
              <Player component={LapStory} inputProps={story.props} {...playerProps} playbackRate={speed} />
            )
          ) : (
            <div className="placeholder">Preview appears here</div>
          )}
          {story && (
            <div className="speed" role="group" aria-label="Preview speed">
              <span>⏩ Speed</span>
              {([1, 2, 3] as const).map((s) => (
                <button key={s} type="button" aria-pressed={speed === s} className={speed === s ? 'on' : ''} onClick={() => setSpeed(s)}>
                  {s}×
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

const playerProps = {
  durationInFrames: DURATION_FRAMES,
  fps: FPS,
  compositionWidth: WIDTH,
  compositionHeight: HEIGHT,
  style: { width: '100%', aspectRatio: `${WIDTH} / ${HEIGHT}`, borderRadius: 16, overflow: 'hidden' },
  controls: true,
  loop: true,
  autoPlay: true,
  acknowledgeRemotionLicense: true,
} as const;

function DropZone({ onFile }: { onFile: (f: File) => void }) {
  const [over, setOver] = useState(false);
  return (
    <label
      className={`drop ${over ? 'over' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const f = e.dataTransfer.files[0];
        if (f) onFile(f);
      }}
    >
      <input type="file" accept=".fit,application/octet-stream" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
      <strong>Choose a FIT file</strong>
      <span>or drop it here. Export the original file from Garmin Connect.</span>
    </label>
  );
}

function Summary({ activity }: { activity: Activity }) {
  const d = formatDistance(activity.distance);
  return (
    <div className="summary">
      <div>
        {new Date(activity.startTime).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })} · {formatClock(activity.duration, true)} · {d.value}{' '}
        {d.unit}
        {!activity.hasGps && ' · no GPS'}
        {activity.laps.length > 1 && ` · ${activity.laps.length} laps`}
      </div>
      <ul>
        {activity.legs.map((l, i) => {
          const ld = formatDistance(l.distance);
          return (
            <li key={i} className={l.kind}>
              <b>{l.label}</b> {formatClock(l.end - l.start)} {l.kind !== 'transition' && `· ${ld.value} ${ld.unit}`}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
