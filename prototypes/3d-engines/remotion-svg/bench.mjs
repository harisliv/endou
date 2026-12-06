// node bench.mjs <chromium|firefox|webkit> [--sky=rain] [--night] [--stills]
// Serves the production build, exports in Playwright, saves the MP4 under ../results and prints one JSON line.
// --stills instead renders single frames of every sky with renderStillOnWeb, into $STILLS_DIR (for looking).
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { chromium, firefox, webkit } from 'playwright';
import { build, preview } from 'vite';

const ENGINE = 'remotion-svg';
const root = dirname(fileURLToPath(import.meta.url));
const results = join(root, '../results');
const [browserName = 'chromium', ...flags] = process.argv.slice(2);
const sky = flags.find((f) => f.startsWith('--sky='))?.slice(6) ?? null;
const night = flags.includes('--night');
const stills = flags.includes('--stills');

const out = { engine: ENGINE, browser: browserName, supported: false, exportSeconds: null, fileBytes: null, jsGzipKB: null, gpu: null, error: null };

/** Resident memory of everything this process started (the browser and its helpers), in MB. */
function childrenRss() {
  const rows = execFileSync('ps', ['-axo', 'pid=,ppid=,rss=,command=']).toString().trim().split('\n').map((l) => l.trim().split(/\s+/));
  const mine = new Set([String(process.pid)]);
  for (let pass = 0; pass < 8; pass++) for (const [pid, ppid] of rows) if (mine.has(ppid)) mine.add(pid);
  // Playwright's WebKit helpers are started by launchd, so they are found by path instead.
  for (const [pid, , , ...cmd] of rows) if (cmd.join(' ').includes('ms-playwright/webkit')) mine.add(pid);
  mine.delete(String(process.pid));
  return rows.filter(([pid, , , cmd]) => mine.has(pid) && !cmd.endsWith('ps')).reduce((sum, r) => sum + Number(r[2]), 0) / 1024;
}

let server;
let browser;
try {
  await build({ root, logLevel: 'error' });
  const assets = join(root, 'dist/assets');
  out.jsGzipKB = Math.round(
    readdirSync(assets).filter((f) => f.endsWith('.js')).reduce((sum, f) => sum + gzipSync(readFileSync(join(assets, f))).length, 0) / 1024,
  );
  server = await preview({ root, logLevel: 'error', preview: { port: 5305, strictPort: false } });
  const url = server.resolvedUrls.local[0];
  if (browserName === 'chromium') {
    // The installed Chrome with the real GPU, not the bundled software-rendering shell.
    browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
  } else {
    browser = await { firefox, webkit }[browserName].launch();
  }
  const page = await browser.newPage({ viewport: { width: 430, height: 932 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(`${url}?${new URLSearchParams({ ...(sky ? { sky } : {}), ...(night ? { night: '1' } : {}) })}`);
  await page.waitForFunction(() => window.__bench, null, { timeout: 30_000 });
  out.gpu = `${await page.evaluate(() => window.__bench.gpu)} (headless ${browser.version()})`;
  mkdirSync(results, { recursive: true });

  if (stills) {
    const dir = process.env.STILLS_DIR;
    const frames = (process.env.STILL_FRAMES ?? '200').split(',').map(Number);
    const skies = (process.env.STILL_SKIES ?? 'clear,partly,cloudy,fog,drizzle,rain,snow,thunder').split(',');
    for (const s of skies)
      for (const frame of frames) {
        const [name, n] = s.split(':');
        const started = Date.now();
        const data = await page.evaluate(([f, k, isNight]) => window.__bench.still(f, k, isNight), [frame, name, n === 'night']);
        writeFileSync(join(dir, `${s.replace(':', '-')}-${frame}.png`), Buffer.from(data, 'base64'));
        console.error(s, frame, `${Date.now() - started} ms`);
      }
    out.supported = true;
  } else {
    const why = await page.evaluate(() => window.__bench.support());
    if (why) throw new Error(why);
    out.supported = true;
    let peak = 0;
    const idle = childrenRss();
    const timer = setInterval(() => (peak = Math.max(peak, childrenRss())), 700);
    const res = await page.evaluate(() => window.__bench.export()).finally(() => clearInterval(timer));
    out.exportSeconds = Math.round(res.seconds * 10) / 10;
    out.fileBytes = res.bytes;
    const suffix = `${sky ? `-${sky}` : ''}${night ? '-night' : ''}`;
    writeFileSync(join(results, `${ENGINE}-${browserName}${suffix}.mp4`), Buffer.from(res.base64, 'base64'));
    console.error(`memory: browser processes ${Math.round(idle)} MB idle, ${Math.round(peak)} MB peak (summed RSS)`);
  }
  if (errors.length) console.error('page errors:', errors.slice(0, 5));
} catch (e) {
  out.error = String(e.message ?? e).split('\n')[0];
} finally {
  await browser?.close();
  await server?.close();
}
console.log(JSON.stringify(out));
process.exit(0);
