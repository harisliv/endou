// node bench.mjs <chromium|firefox|webkit> [query]
// Builds once if needed, serves the build on :5301, exports in Playwright, saves the MP4 under
// ../results and prints one JSON line. With a query (e.g. "sky=rain") the file gets its suffix.
import { execFileSync, execSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { chromium, firefox, webkit } from 'playwright';
import { build, preview } from 'vite';

const browserName = process.argv[2] ?? 'chromium';
const query = process.argv[3] ?? '';
const types = { chromium, firefox, webkit };
if (!types[browserName]) throw new Error('usage: node bench.mjs <chromium|firefox|webkit> [query]');
const root = fileURLToPath(new URL('.', import.meta.url));
process.chdir(root);
const results = new URL('../results/', import.meta.url);
mkdirSync(results, { recursive: true });

await build({ logLevel: 'error' });
const jsGzipKB = Math.round(
  readdirSync('dist/assets')
    .filter((f) => f.endsWith('.js'))
    .reduce((n, f) => n + gzipSync(readFileSync(`dist/assets/${f}`)).length, 0) / 1024,
);
const server = await preview({ logLevel: 'error' });

const out = { engine: 'three', browser: browserName, supported: false, exportSeconds: null, fileBytes: null, jsGzipKB, gpu: null, error: null };
const extra = {};
const launch = { headless: process.env.HEADED !== '1' };
if (browserName === 'chromium')
  Object.assign(launch, { channel: 'chrome', args: ['--enable-gpu', '--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });

/** Resident memory of the browser's whole process tree, MB. */
function treeRss(pid) {
  const rows = execFileSync('ps', ['-axo', 'pid=,ppid=,rss=']).toString().trim().split('\n').map((l) => l.trim().split(/\s+/).map(Number));
  const ids = new Set([pid]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const [p, parent] of rows) if (!ids.has(p) && ids.has(parent)) (ids.add(p), (grew = true));
  }
  return rows.reduce((n, [p, , rss]) => n + (ids.has(p) ? rss : 0), 0) / 1024;
}

let hosted;
let browser;
try {
  hosted = await types[browserName].launchServer(launch);
  browser = await types[browserName].connect(hosted.wsEndpoint());
  extra.version = browser.version();
  const page = await browser.newPage({ viewport: { width: 430, height: 932 } });
  const errors = [];
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && errors.push(m.text().slice(0, 400)));
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 400)));
  await page.goto(`http://localhost:5301/?bench&${query}`);
  await page.waitForFunction(() => window.bench || window.benchError, null, { timeout: 90_000 });
  const failed = await page.evaluate(() => window.benchError);
  extra.console = errors;
  if (failed) throw new Error(failed);
  out.gpu = await page.evaluate(() => window.bench.gpu);
  const unsupported = await page.evaluate(() => window.bench.unsupported);
  const suffix = query ? '-' + query.replace(/sky=|&/g, '').replace(/=1/g, '').replace(/=/g, '') : '';
  // Stills straight from the renderer, for browsers that cannot encode.
  if (unsupported) {
    const png = await page.evaluate(() => window.bench.frame(240));
    writeFileSync(new URL(`three-${browserName}${suffix}-preview-8s.png`, results), Buffer.from(png.split(',')[1], 'base64'));
    throw new Error(unsupported);
  }
  const base = treeRss(hosted.process().pid);
  let peak = base;
  const watch = setInterval(() => (peak = Math.max(peak, treeRss(hosted.process().pid))), 500);
  const done = await page.evaluate(() => window.bench.export()).finally(() => clearInterval(watch));
  const file = new URL(`three-${browserName}${suffix}.mp4`, results);
  writeFileSync(file, Buffer.from(done.base64, 'base64'));
  Object.assign(out, { supported: true, exportSeconds: +done.seconds.toFixed(2), fileBytes: statSync(file).size });
  extra.rssMB = { idle: Math.round(base), peak: Math.round(peak) };
} catch (e) {
  out.error = String(e.message ?? e).slice(0, 600);
} finally {
  await browser?.close();
  await hosted?.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
console.log(JSON.stringify(out));
console.error(JSON.stringify(extra));
