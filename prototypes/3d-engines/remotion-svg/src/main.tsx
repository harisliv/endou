import { Player } from '@remotion/player';
import { StrictMode, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import raceUrl from '../../fixture/race.json?url';
import { exportStill, exportSupport, exportVideo } from './export';
import { FPS, FRAMES, HEIGHT, WIDTH, type Race } from './scene';
import { Story } from './Story';

const SKIES = ['clear', 'partly', 'cloudy', 'fog', 'drizzle', 'rain', 'snow', 'thunder'];
const query = new URLSearchParams(location.search);

declare global {
  interface Window {
    __bench?: {
      gpu: string;
      support: () => Promise<string | null>;
      export: () => Promise<{ seconds: number; base64: string; bytes: number }>;
      still: (frame: number, sky: string | null, night: boolean) => Promise<string>;
    };
  }
}

const toBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1]);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

function gpu(): string {
  const gl = document.createElement('canvas').getContext('webgl');
  if (!gl) return 'no WebGL';
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
}

function App() {
  const [race, setRace] = useState<Race | null>(null);
  const [sky, setSky] = useState<string | null>(query.get('sky'));
  const [night, setNight] = useState<boolean | null>(query.has('night') ? query.get('night') === '1' : null);
  const [support, setSupport] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [video, setVideo] = useState<{ file: File; url: string; seconds: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const props = useMemo(() => (race ? { race, sky, night } : null), [race, sky, night]);

  useEffect(() => {
    void fetch(raceUrl)
      .then((r) => r.json())
      .then(setRace);
    void exportSupport().then(setSupport);
  }, []);
  // A new look makes the last export stale.
  useEffect(() => setVideo(null), [sky, night]);

  useEffect(() => {
    if (!race) return;
    window.__bench = {
      gpu: gpu(),
      support: exportSupport,
      export: async () => {
        const start = performance.now();
        const blob = await exportVideo({ race, sky, night }, setProgress);
        const seconds = (performance.now() - start) / 1000;
        return { seconds, base64: await toBase64(blob), bytes: blob.size };
      },
      still: async (frame, s, n) => toBase64(await exportStill({ race, sky: s, night: n }, frame)),
    };
  }, [race, sky, night]);

  if (!props) return <p>Loading…</p>;

  const run = async () => {
    setError(null);
    setProgress(0);
    try {
      const start = performance.now();
      const blob = await exportVideo(props, setProgress);
      const file = new File([blob], 'endou-3d.mp4', { type: 'video/mp4' });
      setVideo({ file, url: URL.createObjectURL(file), seconds: (performance.now() - start) / 1000 });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    setProgress(null);
  };

  return (
    <main style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, padding: 16 }}>
      <div style={{ width: 'min(390px, 100%, calc((100dvh - 150px) * 9 / 16))', borderRadius: 28, overflow: 'hidden', border: '6px solid #222' }}>
        <Player
          component={Story}
          inputProps={props}
          durationInFrames={FRAMES}
          fps={FPS}
          compositionWidth={WIDTH}
          compositionHeight={HEIGHT}
          style={{ width: '100%' }}
          controls
          loop
          initialFrame={Number(query.get('frame') ?? 0)}
          acknowledgeRemotionLicense
        />
      </div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
        <select value={sky ?? 'clear'} onChange={(e) => setSky(e.target.value)} aria-label="Sky">
          {SKIES.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <label>
          <input type="checkbox" checked={!!night} onChange={(e) => setNight(e.target.checked)} /> night
        </label>
        <button onClick={() => void run()} disabled={progress !== null || support !== null}>
          {progress === null ? 'Export' : `Exporting ${Math.round(progress * 100)}%`}
        </button>
        {video && (
          <>
            <a href={video.url} download={video.file.name}>
              Download ({(video.file.size / 1e6).toFixed(1)} MB, {video.seconds.toFixed(1)} s)
            </a>
            {navigator.canShare?.({ files: [video.file] }) && (
              <button onClick={() => void navigator.share({ files: [video.file] }).catch(() => {})}>Share</button>
            )}
          </>
        )}
      </div>
      {(support || error) && <p role="alert">{support ?? error}</p>}
    </main>
  );
}

document.body.style.cssText = 'margin:0;background:#0b0d11;color:#eee;font:14px system-ui';
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
