// node probe.mjs <chromium|firefox|webkit>: runs every capture case in src/probe.tsx and writes
// results/remotion-three-probe-<browser>.json.
import { execFileSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch } from './browsers.mjs';
import { RESULTS, ROOT, serve } from './server.mjs';

const name = process.argv[2] ?? 'chromium';
execFileSync('npx', ['vite', 'build'], { cwd: ROOT, stdio: 'ignore' });
const server = await serve(join(ROOT, 'dist-upload'));
const browser = await launch(name);
let page;
const warnings = new Map();
let current = '';
const open = async () => {
  await page?.close();
  page = await browser.newPage();
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && warnings.set(current, [...(warnings.get(current) ?? []), m.text().slice(0, 200)].slice(0, 4)));
  page.on('pageerror', (e) => warnings.set(current, [...(warnings.get(current) ?? []), e.message.slice(0, 200)]));
  await page.goto(`${server.url}/probe.html`);
  await page.waitForFunction(() => !!window.probe);
};
await open();
const rows = [];
for (const c of await page.evaluate(() => window.probeCases)) {
  // A fresh page per case: a failed render must not leak a GL context into the next.
  await open();
  current = c;
  const row = await page.evaluate((n) => window.probe(n), c).catch((e) => ({ case: c, frames: [], error: e.message.slice(0, 300) }));
  row.console = warnings.get(c) ?? [];
  rows.push(row);
  console.log(c, row.error ?? row.frames.map((f) => `f${f.frame} c=${f.centre} k=${f.corner} r=${f.right} lit=${f.lit}`).join(' | '));
}
writeFileSync(join(RESULTS, `remotion-three-probe-${name}.json`), JSON.stringify({ browser: name, version: browser.version(), rows }, null, 1));
await browser.close();
server.close();
rmSync(join(ROOT, 'dist-upload'), { recursive: true, force: true });
