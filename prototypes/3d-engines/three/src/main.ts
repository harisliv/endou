// The page: a phone-shaped preview with play, scrub, sky switches and Export.

import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource-variable/inter';
import { CONDITIONS, FPS, FRAMES, readOptions } from './data';
import { createStory } from './engine';
import { checkExportSupport, exportVideo } from './export';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const query = new URLSearchParams(location.search);
const options = readOptions(location.search);

const play = $<HTMLButtonElement>('play');
const scrub = $<HTMLInputElement>('scrub');
const exportButton = $<HTMLButtonElement>('export');
const status = $('status');
const sky = $<HTMLSelectElement>('sky');
const night = $<HTMLInputElement>('night');

for (const c of CONDITIONS) sky.add(new Option(c, c, false, c === options.condition));
night.checked = options.night;
const reload = () => {
  query.set('sky', sky.value);
  query.set('night', night.checked ? '1' : '0');
  location.search = query.toString();
};
sky.onchange = reload;
night.onchange = reload;

async function main() {
  const story = await createStory($<HTMLCanvasElement>('stage'), options, query.get('gl') === '1');
  const gpu = await story.gpuName();
  const unsupported = await checkExportSupport();
  scrub.max = String(FRAMES - 1);

  let frame = Number(query.get('frame') ?? 0);
  let playing = !query.has('frame') && !query.has('bench');
  let busy = false;
  let last = 0;

  const show = () => {
    story.render(frame);
    scrub.value = String(frame);
  };
  const tick = (now: number) => {
    if (playing && !busy && now - last >= 1000 / FPS - 2) {
      last = now;
      frame = (frame + 1) % FRAMES;
      show();
    }
    play.textContent = playing ? 'Pause' : 'Play';
    requestAnimationFrame(tick);
  };
  show();
  requestAnimationFrame(tick);

  play.onclick = () => (playing = !playing);
  scrub.oninput = () => {
    playing = false;
    frame = Number(scrub.value);
    show();
  };
  status.textContent = unsupported ?? gpu;
  exportButton.disabled = !!unsupported;

  async function run() {
    busy = true;
    exportButton.disabled = true;
    const started = performance.now();
    try {
      const blob = await exportVideo(story, (share) => (status.textContent = `Exporting ${Math.round(share * 100)}%`));
      const seconds = (performance.now() - started) / 1000;
      status.textContent = `Exported ${(blob.size / 1e6).toFixed(1)} MB in ${seconds.toFixed(1)} s`;
      return { blob, seconds };
    } finally {
      busy = false;
      exportButton.disabled = false;
      show();
    }
  }

  const save = (blob: Blob) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `endou-race-${options.condition}${options.night ? '-night' : ''}.mp4`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  };
  exportButton.onclick = async () => {
    try {
      save((await run()).blob);
    } catch (e) {
      status.textContent = (e as Error).message;
    }
  };

  // For bench.mjs.
  Object.assign(window, {
    bench: {
      gpu,
      unsupported,
      async export() {
        const { blob, seconds } = await run();
        const url = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.readAsDataURL(blob);
        });
        return { seconds, bytes: blob.size, base64: url.slice(url.indexOf(',') + 1) };
      },
      frame(n: number) {
        playing = false;
        frame = n;
        show();
        return story.canvas.toDataURL('image/png');
      },
    },
  });
}

main().catch((e) => {
  status.textContent = (e as Error).message;
  Object.assign(window, { benchError: String((e as Error).stack ?? e) });
});
