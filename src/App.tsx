import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Player } from '@remotion/player';
import { parseFit } from './fit/parseFit';
import { buildStoryMap, type AreaLevel, type StoryMap } from './map/buildMap';
import { FullBleed, FULL_BLEED_LABEL_BOX, FULL_BLEED_ROUTE_BOX, type StoryProps } from './story/FullBleed';
import { DURATION_FRAMES, FPS, HEIGHT, WIDTH } from './story/timeline';
import { checkExportSupport, renderStory, shareOrDownload } from './export/exportVideo';
import { formatClock, formatDistance } from './story/format';
import type { Activity } from './model';
import { StravaPanel } from './strava/StravaPanel';

type ExportState = { kind: 'idle' } | { kind: 'rendering'; progress: number } | { kind: 'done'; message: string } | { kind: 'error'; message: string };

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

  useEffect(() => {
    if (!activity) return;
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
  }, [activity, areaLevel, trimMeters]);

  const props: StoryProps | null = useMemo(() => (activity && map ? { activity, map, showHr } : null), [activity, map, showHr]);

  const onExport = async () => {
    if (!props) return;
    const unsupported = await checkExportSupport();
    if (unsupported) {
      setExportState({ kind: 'error', message: unsupported });
      return;
    }
    const ac = new AbortController();
    abortRef.current = ac;
    setExportState({ kind: 'rendering', progress: 0 });
    try {
      const blob = await renderStory(props, (p) => setExportState({ kind: 'rendering', progress: p }), ac.signal);
      const how = await shareOrDownload(blob, `${fileName.replace(/\.fit$/i, '') || 'story'}.mp4`);
      setExportState({ kind: 'done', message: how === 'shared' ? 'Video ready.' : `Saved ${(blob.size / 1e6).toFixed(1)} MB MP4.` });
    } catch (e) {
      if (ac.signal.aborted) setExportState({ kind: 'idle' });
      else setExportState({ kind: 'error', message: e instanceof Error ? e.message : String(e) });
    }
  };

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
              <label className="check">
                <input type="checkbox" checked={showHr} onChange={(e) => setShowHr(e.target.checked)} />
                Show heart rate
              </label>
            </fieldset>
          )}

          {props && (
            <div className="export">
              {exportState.kind === 'rendering' ? (
                <>
                  <progress value={exportState.progress} max={1} />
                  <span>{Math.round(exportState.progress * 100)}%</span>
                  <button type="button" onClick={() => abortRef.current?.abort()}>
                    Cancel
                  </button>
                </>
              ) : (
                <button type="button" className="primary" onClick={onExport}>
                  Export MP4
                </button>
              )}
              {exportState.kind === 'done' && <p className="status">{exportState.message}</p>}
              {exportState.kind === 'error' && <p className="error">Export failed: {exportState.message}</p>}
            </div>
          )}
        </section>

        <section className="preview">
          {props ? (
            <Player
              component={FullBleed}
              inputProps={props}
              durationInFrames={DURATION_FRAMES}
              fps={FPS}
              compositionWidth={WIDTH}
              compositionHeight={HEIGHT}
              style={{ width: '100%', aspectRatio: `${WIDTH} / ${HEIGHT}`, borderRadius: 16, overflow: 'hidden' }}
              controls
              loop
              autoPlay
              playbackRate={speed}
              acknowledgeRemotionLicense
            />
          ) : (
            <div className="placeholder">Preview appears here</div>
          )}
          {props && (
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
