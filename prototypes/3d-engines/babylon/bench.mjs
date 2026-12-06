// node bench.mjs <chromium|firefox|webkit> [--gl] [--sky=<sky>] [--night] [--headed] [--skip-build]
// Serves the production build, exports in Playwright, decodes the MP4 again and prints one JSON line.
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { chromium, firefox, webkit } from 'playwright';
import { preview } from 'vite';

const browserName = process.argv[2] ?? 'chromium';
const flag = (n) => process.argv.includes(`--${n}`);
const sky = process.argv.find((a) => a.startsWith('--sky='))?.split('=')[1];
const suffix = `${flag('gl') ? '-webgl2' : ''}${sky ? `-${sky}` : ''}${flag('night') ? '-night' : ''}`;
const results = new URL('../results/', import.meta.url);
mkdirSync(results, { recursive: true });
const out = (name) => new URL(name, results);

if (!flag('skip-build')) execSync('npx vite build', { cwd: import.meta.dirname, stdio: 'ignore' });
const server = await preview({ root: import.meta.dirname, preview: { port: 5302, strictPort: true }, logLevel: 'silent' });
const base = 'http://localhost:5302/';

const line = { engine: 'babylon', browser: browserName, supported: false, exportSeconds: null, fileBytes: null, jsGzipKB: null, gpu: null, error: null };
let browser;
try {
  const launch = {
    chromium: () => chromium.launch({ channel: 'chrome', headless: !flag('headed'), args: ['--enable-gpu', '--use-angle=metal', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist'] }),
    firefox: () => firefox.launch({ headless: !flag('headed'), firefoxUserPrefs: { 'dom.webgpu.enabled': true, 'webgl.force-enabled': true } }),
    webkit: () => webkit.launch({ headless: !flag('headed') }),
  }[browserName];
  browser = await launch();
  line.version = browser.version();

  const open = async (query) => {
    const page = await browser.newPage({ viewport: { width: 430, height: 932 } });
    const logs = [];
    const external = [];
    const scripts = new Map();
    page.on('console', (m) => ['error', 'warning'].includes(m.type()) && logs.push(m.text().slice(0, 600)));
    page.on('pageerror', (e) => logs.push(String(e).slice(0, 600)));
    page.on('request', (r) => !r.url().startsWith(base) && !/^(data|blob):/.test(r.url()) && external.push(r.url()));
    page.on('response', async (r) => {
      if (r.url().startsWith(base) && r.url().endsWith('.js')) scripts.set(r.url(), r.body().then((b) => gzipSync(b).length).catch(() => 0));
    });
    await page.goto(`${base}?bench=1${query}`);
    await page.waitForFunction(() => window.proto || window.protoError, null, { timeout: 120_000 });
    const failed = await page.evaluate(() => window.protoError);
    if (failed) throw new Error(`${failed}\n${logs.join('\n')}`);
    return { page, logs, external, scripts };
  };

  const query = `${flag('gl') ? '&gl=1' : ''}${sky ? `&sky=${sky}` : ''}${flag('night') ? '&night=1' : ''}`;
  const main = await open(query);
  const info = await main.page.evaluate(() => window.proto.info());
  line.gpu = info.gpu;
  line.api = info.api;
  line.scene = { meshes: info.meshes, vertices: info.vertices };

  const shots = [60, 240, 420];
  const r = await main.page.evaluate((s) => window.proto.export(s), shots);
  const mp4 = Buffer.from(r.base64, 'base64');
  writeFileSync(out(`babylon-${browserName}${suffix}.mp4`), mp4);
  for (const f of shots) {
    if (r.check.shots[f]) writeFileSync(out(`babylon-${browserName}${suffix}-${f / 30}s.png`), Buffer.from(r.check.shots[f].split(',')[1], 'base64'));
  }
  line.supported = true;
  line.exportSeconds = +r.seconds.toFixed(2);
  line.renderSeconds = +r.renderSeconds.toFixed(2);
  line.fileBytes = r.bytes;
  line.encoder = r.encoder;
  line.decodedFrames = r.check.decoded;
  line.size = `${r.check.width}x${r.check.height}`;
  line.duration = +r.check.duration.toFixed(3);
  line.jsGzipKB = Math.round((await Promise.all(main.scripts.values())).reduce((a, b) => a + b, 0) / 1024);
  // JS heap only (Chrome); GPU memory isn't visible to the page.
  line.jsHeapMB = await main.page.evaluate(() => (performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null));
  if (main.external.length) line.externalRequests = main.external;
  if (main.logs.length) line.console = [...new Set(main.logs)].slice(0, 6);
  if (r.check.decoded !== 450) line.error = `decoded ${r.check.decoded} frames, expected 450`;
  await main.page.close();

  // One frame of the rain story, out of its own export.
  if (!sky && !flag('night')) {
    const rain = await open(`${query}&sky=rain`);
    const rr = await rain.page.evaluate(() => window.proto.export([240]));
    writeFileSync(out(`babylon-${browserName}${suffix}-rain-8s.png`), Buffer.from(rr.check.shots[240].split(',')[1], 'base64'));
    line.rainExportSeconds = +rr.seconds.toFixed(2);
    line.rainFileBytes = rr.bytes;
    await rain.page.close();
  }
} catch (e) {
  line.error = String(e.message ?? e).slice(0, 1500);
}
await browser?.close();
await new Promise((r) => server.httpServer.close(r));
console.log(JSON.stringify(line));
process.exit(0);
