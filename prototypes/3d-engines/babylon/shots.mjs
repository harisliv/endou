// node shots.mjs <outDir> "<query>:<frame>" …  Renders single frames from the production build in Chrome.
import { writeFileSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { preview } from 'vite';

const [dir, ...specs] = process.argv.slice(2);
mkdirSync(dir, { recursive: true });
const server = await preview({ root: import.meta.dirname, logLevel: 'silent' });
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-unsafe-webgpu'] });
for (const spec of specs) {
  const [query, frame] = spec.split(':');
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log(query, String(e)));
  page.on('console', (m) => m.type() === 'error' && console.log(query, m.text().slice(0, 300)));
  await page.goto(`http://localhost:5302/?bench=1&${query}`);
  await page.waitForFunction(() => window.proto || window.protoError);
  const url = await page.evaluate((f) => window.proto.png(f), Number(frame));
  writeFileSync(`${dir}/${query.replace(/[^a-z0-9]+/gi, '_')}_${frame}.png`, Buffer.from(url.split(',')[1], 'base64'));
  await page.close();
}
await browser.close();
server.httpServer.close();
process.exit(0);
