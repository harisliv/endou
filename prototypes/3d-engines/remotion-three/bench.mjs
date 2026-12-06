// node bench.mjs <chromium|firefox|webkit>
// Serves the production build, exports in Playwright, saves results/remotion-three-<browser>.mp4 and prints one
// JSON line. Chromium is the installed Google Chrome on the real GPU.
import { execFileSync } from 'node:child_process';
import { existsSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { launch } from './browsers.mjs';
import { RESULTS, ROOT, serve } from './server.mjs';

const name = process.argv[2] ?? 'chromium';
const headed = process.argv.includes('--headed');
const query = process.argv.find((a) => a.startsWith('--query='))?.slice(8) ?? '';
const engine = 'remotion-three';

execFileSync('npx', ['vite', 'build'], { cwd: ROOT, stdio: 'ignore' });
const tmp = join(ROOT, 'dist-upload', name);
rmSync(tmp, { recursive: true, force: true });
const server = await serve(tmp);
const out = { engine, browser: name, supported: false, exportSeconds: null, fileBytes: null, jsGzipKB: null, gpu: null, error: null };

/** Resident memory of everything this script started (the browser and its helpers), in MB. */
function treeRssMB() {
  const lines = execFileSync('ps', ['-axww', '-o', 'pid=,ppid=,rss=,command=']).toString().trim().split('\n');
  const rows = lines.map((l) => l.trim().split(/\s+/).slice(0, 3).map(Number));
  const mine = new Set([process.pid]);
  // WebKit's web and GPU processes are XPC services, not children of the script.
  for (const l of lines) if (l.includes('ms-playwright/webkit')) mine.add(Number(l.trim().split(/\s+/)[0]));
  for (let grew = true; grew; ) {
    grew = false;
    for (const [pid, ppid] of rows) if (!mine.has(pid) && mine.has(ppid)) (mine.add(pid), (grew = true));
  }
  return rows.reduce((sum, [pid, , rss]) => sum + (pid !== process.pid && mine.has(pid) ? rss : 0), 0) / 1024;
}

let browser;
let peak = 0;
let sampler;
try {
  browser = await launch(name, { headless: !headed });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.on('pageerror', (e) => console.error('pageerror:', e.message));
  await page.goto(`${server.url}/?${query}`);
  await page.waitForFunction(() => !!window.bench, null, { timeout: 60_000 });
  await page.waitForSelector('canvas', { timeout: 30_000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const idle = treeRssMB();
  sampler = setInterval(() => (peak = Math.max(peak, treeRssMB())), 500);
  Object.assign(out, await page.evaluate(() => window.bench()));
  out.memoryMB = { idle: Math.round(idle), peak: Math.round(peak) };
  out.jsGzipKB = server.jsGzipKB();
  out.browserVersion = browser.version();
} catch (e) {
  out.error = String(e?.message ?? e).slice(0, 500);
} finally {
  clearInterval(sampler);
  await browser?.close();
  server.close();
}
const video = join(tmp, 'video.mp4');
if (existsSync(video) && statSync(video).size > 0) renameSync(video, join(RESULTS, `${engine}-${name}${query.startsWith('sky=') ? `-${query.slice(4)}` : ''}.mp4`));
rmSync(join(ROOT, 'dist-upload'), { recursive: true, force: true });
console.log(JSON.stringify(out));
