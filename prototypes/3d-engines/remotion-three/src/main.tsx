// The page: a phone-shaped preview with play, scrub, the sky switches and Export.
import { Player, type PlayerRef } from '@remotion/player';
import { StrictMode, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { buildModel, conditions, DURATION, FPS, HEIGHT, loadRace, SKY_CHOICES, WIDTH, type Race } from './data';
import { checkSupport, exportFrame, exportStory } from './export';
import { fontsReady } from './fonts';
import { Story } from './Story';
import type { Sky } from '../../../../packages/core/src/weather';
import './style.css';

const params = new URLSearchParams(location.search);

/** The GPU behind WebGL, so a software renderer shows up in the bench. */
function gpuName(): string {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return 'no WebGL2';
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return name;
}

declare global {
  interface Window {
    still?: (frame: number, name: string) => Promise<void>;
    bench?: () => Promise<{ supported: boolean; exportSeconds: number | null; fileBytes: number | null; gpu: string; error: string | null }>;
  }
}

function App({ race }: { race: Race }) {
  const model = useMemo(() => buildModel(race), [race]);
  const [sky, setSky] = useState<Sky | null>((params.get('sky') as Sky) || null);
  const [night, setNight] = useState(params.get('night') === '1');
  const cond = useMemo(() => conditions(race.weather, sky, night || null), [race, sky, night]);
  const props = useMemo(() => ({ model, cond, fx: params.get('fx') === 'none' ? ('none' as const) : ('bloom' as const) }), [model, cond]);

  const player = useRef<PlayerRef>(null);
  const [frame, setFrame] = useState(Number(params.get('frame') ?? 0));
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [result, setResult] = useState<{ url: string; file: File; seconds: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const p = player.current;
    if (!p) return;
    const update = (e: { detail: { frame: number } }) => setFrame(e.detail.frame);
    const play = () => setPlaying(true);
    const pause = () => setPlaying(false);
    p.addEventListener('frameupdate', update);
    p.addEventListener('play', play);
    p.addEventListener('pause', pause);
    return () => {
      p.removeEventListener('frameupdate', update);
      p.removeEventListener('play', play);
      p.removeEventListener('pause', pause);
    };
  }, []);

  useEffect(() => {
    window.still = async (frame, name) => {
      await fetch(`/upload?name=${name}`, { method: 'POST', body: await exportFrame(props, frame) });
    };
    window.bench = async () => {
      const gpu = gpuName();
      try {
        const support = await checkSupport();
        if (!support.supported) return { supported: false, exportSeconds: null, fileBytes: null, gpu, error: support.why };
        // The preview's own GL context would compete with the export's.
        player.current?.pause();
        const t0 = performance.now();
        const blob = await exportStory(props, () => {});
        const seconds = (performance.now() - t0) / 1000;
        await fetch(`/upload?name=video.mp4`, { method: 'POST', body: blob });
        return { supported: true, exportSeconds: Math.round(seconds * 10) / 10, fileBytes: blob.size, gpu, error: null };
      } catch (e) {
        return { supported: true, exportSeconds: null, fileBytes: null, gpu, error: String((e as Error)?.message ?? e) };
      }
    };
  }, [props]);

  const run = async () => {
    setError(null);
    setResult(null);
    player.current?.pause();
    const support = await checkSupport();
    if (!support.supported) return setError(support.why ?? 'This browser cannot export video.');
    setProgress(0);
    try {
      const t0 = performance.now();
      const blob = await exportStory(props, setProgress);
      const file = new File([blob], 'endou-triathlon-3d.mp4', { type: 'video/mp4' });
      setResult({ url: URL.createObjectURL(blob), file, seconds: (performance.now() - t0) / 1000 });
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
    } finally {
      setProgress(null);
    }
  };

  // navigator.share must run inside a fresh tap, never after the render.
  const share = () => result && navigator.share({ files: [result.file] }).catch(() => {});

  return (
    <main>
      <div className="phone">
        <Player
          ref={player}
          component={Story}
          inputProps={props}
          durationInFrames={DURATION}
          fps={FPS}
          compositionWidth={WIDTH}
          compositionHeight={HEIGHT}
          initialFrame={frame}
          style={{ width: '100%', height: '100%' }}
          loop
          acknowledgeRemotionLicense
        />
      </div>
      <div className="controls">
        <div className="row">
          <button onClick={() => (playing ? player.current?.pause() : player.current?.play())}>{playing ? 'Pause' : 'Play'}</button>
          <input aria-label="Scrub" type="range" min={0} max={DURATION - 1} value={frame} onChange={(e) => { player.current?.pause(); player.current?.seekTo(Number(e.target.value)); setFrame(Number(e.target.value)); }} />
          <span className="time">{(frame / FPS).toFixed(1)} s</span>
        </div>
        <div className="row">
          <select aria-label="Sky" value={sky ?? ''} onChange={(e) => setSky((e.target.value || null) as Sky | null)}>
            <option value="">Sky from data</option>
            {SKY_CHOICES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <label><input type="checkbox" checked={night} onChange={(e) => setNight(e.target.checked)} /> Night</label>
          <button className="primary" onClick={run} disabled={progress !== null}>{progress === null ? 'Export' : `${Math.round(progress * 100)}%`}</button>
        </div>
        {error && <p role="alert">{error}</p>}
        {result && (
          <div className="row">
            <span>{(result.file.size / 1e6).toFixed(1)} MB in {result.seconds.toFixed(1)} s</span>
            <a href={result.url} download={result.file.name}>Download</a>
            {navigator.canShare?.({ files: [result.file] }) && <button onClick={share}>Share</button>}
          </div>
        )}
      </div>
    </main>
  );
}

Promise.all([loadRace(), fontsReady()]).then(([race]) => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App race={race} />
    </StrictMode>,
  );
});
