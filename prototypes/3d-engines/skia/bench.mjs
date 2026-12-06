// node bench.mjs <chromium|firefox|webkit> [--sky=rain] [--night] [--headed]
// Serves the production build, exports the video in the browser, checks it decodes and saves frames.
import { execSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { chromium, firefox, webkit } from 'playwright';
import { preview } from 'vite';

const [name = 'chromium', ...flags] = process.argv.slice(2);
const sky = flags.find((f) => f.startsWith('--sky='))?.slice(6);
const night = flags.includes('--night');
const headed = flags.includes('--headed');
const variant = `${sky ? `-${sky}` : ''}${night ? '-night' : ''}`;
const out = new URL('../results/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });

const result = { engine: 'skia', browser: name, supported: false, exportSeconds: null, fileBytes: null, jsGzipKB: null, gpu: null, error: null };
const extra = {};

const chromeArgs = ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-precise-memory-info'];
const launch = {
  chromium: () => chromium.launch({ channel: 'chrome', headless: !headed, args: chromeArgs }),
  firefox: () => firefox.launch({ headless: !headed }),
  webkit: () => webkit.launch({ headless: !headed }),
}[name];

let server;
let browser;
try {
  if (!flags.includes('--no-build')) execSync('npx vite build --logLevel=error', { cwd: import.meta.dirname, stdio: 'inherit' });
  const gz = (ext) =>
    Math.round(
      readdirSync(`${import.meta.dirname}/dist/assets`)
        .filter((f) => f.endsWith(ext))
        .reduce((s, f) => s + gzipSync(readFileSync(`${import.meta.dirname}/dist/assets/${f}`)).length, 0) / 1024,
    );
  result.jsGzipKB = gz('.js');
  extra.wasmGzipKB = gz('.wasm');
  server = await preview({ root: import.meta.dirname, preview: { port: 5304, strictPort: true }, logLevel: 'error' });
  browser = await launch();
  extra.version = browser.version();

  const open = async (b) => {
    const page = await b.newPage({ viewport: { width: 430, height: 932 } });
    page.on('pageerror', (e) => console.error('page:', e.message));
    page.on('console', (m) => m.type() === 'error' && console.error('console:', m.text()));
    const query = new URLSearchParams({ bench: '1', ...(sky && { sky }), ...(night && { night: '1' }) });
    const t0 = Date.now();
    await page.goto(`http://localhost:5304/?${query}`);
    await page.waitForSelector('body[data-ready]', { timeout: 60_000 });
    if ((await page.getAttribute('body', 'data-ready')) !== '1') throw new Error(await page.textContent('#status'));
    extra.readyMs ??= Date.now() - t0;
    return page;
  };

  const page = await open(browser);
  result.gpu = await page.evaluate(() => window.__endou.renderer());
  extra.preview = await page.evaluate(() => window.__endou.time());
  const run = await page.evaluate(() => window.__endou.export());
  const { data, ...stats } = run;
  result.supported = true;
  result.exportSeconds = Number(stats.seconds.toFixed(2));
  result.fileBytes = stats.bytes;
  result.gpu = stats.gpu;
  Object.assign(extra, { drawMsPerFrame: Number(stats.drawMsPerFrame.toFixed(1)), wasmHeapMB: stats.wasmHeapMB, jsHeapMB: stats.jsHeapMB });
  const base = `skia-${name}${variant}`;
  writeFileSync(`${out}${base}.mp4`, Buffer.from(data, 'base64'));

  // Decode it back: in the browser that made it, or in Chrome when that one cannot.
  const at = [2, 8, 14];
  let check;
  try {
    check = await page.evaluate((s) => window.__endou.verify(s), at);
    extra.verifiedIn = name;
  } catch (e) {
    const chrome = await chromium.launch({ channel: 'chrome' });
    const other = await open(chrome);
    check = await other.evaluate(([s, d]) => window.__endou.verify(s, d), [at, data]);
    extra.verifiedIn = `chromium (own decode failed: ${e.message.split('\n')[0]})`;
    await chrome.close();
  }
  const { shots, ...info } = check;
  Object.assign(extra, info);
  shots.forEach((s, i) => s && writeFileSync(`${out}${base}-${at[i]}s.png`, Buffer.from(s, 'base64')));
  if (info.frames !== 450) result.error = `decoded ${info.frames} frames, expected 450`;
} catch (e) {
  result.error = e.message.split('\n')[0];
} finally {
  await browser?.close();
  await server?.close();
}
console.error(JSON.stringify(extra));
console.log(JSON.stringify(result));
process.exit(result.error ? 1 : 0);
