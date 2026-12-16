// The stills harness: renders frames of one design direction through the engine and reports them like the
// bench does, so lab/matrix/server.mjs saves them as PNGs and run.mjs knows when it is done.
//
//   index.html?auto=1&label=<label>&dir=<slug>[&frames=450,899]
//
// Loads packages/engine/src/stories/directions/<slug>.ts, loads the metrics of its FACES, builds its scene on
// the demo run and sends, in order:
//   frame    one per listed frame: { engine: <slug>, kind: 'still', frame, png } (default: MID_FRAME and the last)
//   result   { engine: <slug>, test: 'stills', ok, faces: { id: { loaded, widthError } }, overflows, problems… }
//   done
// The checks walk every frame of the scene (draw lists only, nothing painted), not just the stills.

import { createBackend } from '@endou/engine/canvas2d';
import { textNodes, type Node, type Scene } from '@endou/engine/drawlist';
import { renderStill } from '@endou/engine/export';
import { STORY, type DirectionModule } from '@endou/engine/stories/directions/_types';
import { loadMetrics, textExtent } from '@endou/engine/text';
import { runData } from './data';

const DIRECTIONS = import.meta.glob<DirectionModule>([
  '../../../packages/engine/src/stories/directions/*.ts',
  '!../../../packages/engine/src/stories/directions/_*.ts',
]);

const params = new URLSearchParams(location.search);
const auto = params.has('auto') || location.hash === '#auto';
const label = params.get('label') ?? 'manual';
const slug = params.get('dir') ?? 'sample';

const logEl = document.getElementById('log')!;
const stillsEl = document.getElementById('stills')!;
const log = (line: string) => {
  logEl.textContent += `\n${line}`;
};
const errorText = (e: unknown) => String((e as Error)?.message ?? e);

// ---------- reporting, as in apps/bench ----------

let queue: Promise<unknown> = Promise.resolve();
function report(id: string, data: Record<string, unknown> = {}) {
  const body = JSON.stringify({ id, label, at: Date.now(), ...data });
  if (location.protocol.startsWith('http'))
    queue = queue.then(() => fetch('report', { method: 'POST', body }).catch(() => {}));
  return queue;
}

const dataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

// ---------- checks ----------

function numbers(nodes: Node[]) {
  let bad = 0;
  const walk = (v: unknown) => {
    if (typeof v === 'number') {
      if (!Number.isFinite(v)) bad++;
    } else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(nodes);
  return bad;
}

/** Every frame's draw list: text that leaves its box, text without a box, faces not listed, numbers that are not. */
function checkFrames(scene: Scene) {
  const faces = new Set(scene.faces);
  const out = {
    overflows: 0,
    unboxed: 0,
    unlistedFaces: [] as string[],
    nonFinite: 0,
    examples: [] as string[],
    drawListMs: 0,
  };
  const unlisted = new Set<string>();
  const t0 = performance.now();
  for (let f = 0; f < scene.frames; f++) {
    const nodes = scene.sceneAt(f);
    const bad = numbers(nodes);
    out.nonFinite += bad;
    if (bad && out.examples.length < 12) out.examples.push(`frame ${f}: ${bad} numbers are not finite`);
    for (const n of textNodes(nodes)) {
      if (!faces.has(n.face)) unlisted.add(n.face);
      if (!n.box) {
        out.unboxed++;
        continue;
      }
      const [x0, x1] = textExtent(n);
      if (x0 < n.box[0] - 0.5 || x1 > n.box[1] + 0.5) {
        out.overflows++;
        if (out.examples.length < 12)
          out.examples.push(`frame ${f}: "${n.text}" ${x0.toFixed(1)}–${x1.toFixed(1)} leaves ${n.box[0]}–${n.box[1]}`);
      }
    }
  }
  out.drawListMs = +((performance.now() - t0) / scene.frames).toFixed(3);
  out.unlistedFaces = [...unlisted];
  return out;
}

// ---------- the run ----------

async function main() {
  const key = Object.keys(DIRECTIONS).find((k) => k.endsWith(`/${slug}.ts`));
  if (!key)
    throw new Error(
      `No direction "${slug}"; there are: ${Object.keys(DIRECTIONS)
        .map((k) => k.split('/').pop()!.replace(/\.ts$/, ''))
        .join(', ')}`,
    );
  const mod = await DIRECTIONS[key]();
  if (mod.meta?.slug !== slug) throw new Error(`${slug}.ts: meta.slug is "${mod.meta?.slug}", not "${slug}"`);
  if (!Array.isArray(mod.FACES) || !mod.FACES.length)
    throw new Error(`${slug}.ts must export FACES, the bundled face ids it draws with`);
  log(`${mod.meta.name}: ${mod.meta.concept}`);

  await loadMetrics(mod.FACES);
  const data = await runData();
  const t0 = performance.now();
  const scene = mod.scene(data);
  const buildMs = Math.round(performance.now() - t0);
  const problems: string[] = [];
  for (const [k, want] of Object.entries(STORY)) {
    const got = scene[k as keyof typeof STORY];
    if (got !== want) problems.push(`scene.${k} is ${got}, should be ${want}`);
  }
  const extra = scene.faces.filter((f) => !mod.FACES.includes(f));
  if (extra.length) problems.push(`scene.faces has ${extra.join(', ')}, which FACES does not list`);

  const frames = (params.get('frames') ?? `${mod.MID_FRAME},${scene.frames - 1}`)
    .split(',')
    .map(Number)
    .filter((f) => Number.isInteger(f) && f >= 0 && f < scene.frames);
  for (const frame of frames) {
    const t = performance.now();
    const png = await renderStill(scene, frame);
    log(`frame ${frame}: ${Math.round(performance.now() - t)} ms, ${(png.size / 1024).toFixed(0)} kB`);
    const img = document.createElement('img');
    img.src = URL.createObjectURL(png);
    stillsEl.append(img);
    await report('frame', { engine: slug, kind: 'still', frame, png: await dataUrl(png) });
  }

  // The browser's own width for each face against ours (the backend's startup check, per face).
  const backend = await createBackend({ width: 8, height: 8, faces: scene.faces });
  const faces = backend.checks.faces;
  backend.dispose();

  const checked = checkFrames(scene);
  if (checked.unlistedFaces.length)
    problems.push(`text uses faces scene.faces does not list: ${checked.unlistedFaces.join(', ')}`);
  if (checked.overflows) problems.push(`${checked.overflows} text nodes leave their box`);
  if (checked.nonFinite) problems.push(`${checked.nonFinite} numbers are not finite`);
  const badFace = Object.entries(faces).filter(([, f]) => !f.loaded || f.widthError > 0.01);
  if (badFace.length)
    problems.push(
      `faces that did not load or measure off: ${badFace.map(([id, f]) => `${id} (${f.loaded ? `width ${f.widthError}` : 'not loaded'})`).join(', ')}`,
    );

  const result = {
    engine: slug,
    test: 'stills',
    ok: problems.length === 0,
    problems,
    frames,
    buildMs,
    faces,
    ...checked,
  };
  log(JSON.stringify(result, null, 1));
  await report('result', result);
}

window.addEventListener(
  'error',
  (e) => void report('page-error', { message: e.message, source: `${e.filename}:${e.lineno}` }),
);
window.addEventListener('unhandledrejection', (e) => void report('page-error', { message: errorText(e.reason) }));

async function run() {
  log(`${slug} · ${label}`);
  try {
    await main();
  } catch (e) {
    let error = errorText(e);
    if (/metrics are not loaded/.test(error))
      error += ` (list every face the direction draws with in its FACES export)`;
    log(`FAILED: ${error}`);
    await report('result', { engine: slug, test: 'stills', ok: false, error, stack: (e as Error)?.stack ?? null });
  }
  await report('done');
  await queue;
  log('done');
}

if (auto) void run();
else {
  const button = document.createElement('button');
  button.textContent = `Render ${slug}`;
  button.style.cssText =
    'margin:16px;padding:12px 20px;font:inherit;border-radius:8px;background:#38bdf8;color:#04121c';
  button.onclick = () => {
    button.remove();
    void run();
  };
  document.body.prepend(button);
}
