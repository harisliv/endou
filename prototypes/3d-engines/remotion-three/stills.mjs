// Renders single frames through the export path: node stills.mjs <browser> <out-dir> <frame[:query]>...
import { launch } from './browsers.mjs';
import { serve } from './server.mjs';

const [browserName, out, ...shots] = process.argv.slice(2);
const server = await serve(out);
const browser = await launch(browserName);
const page = await browser.newPage();
page.on('console', (m) => m.type() === 'error' && console.error('console:', m.text().slice(0, 300)));
page.on('pageerror', (e) => console.error('pageerror:', e.message));
let loaded = null;
for (const shot of shots) {
  const [frame, query = ''] = shot.split(':');
  if (loaded !== query) {
    await page.goto(`${server.url}/?${query}`);
    await page.waitForFunction(() => !!window.still);
    loaded = query;
  }
  const t0 = Date.now();
  await page.evaluate(([f, n]) => window.still(f, n), [Number(frame), `${frame}${query ? '-' + query.replace(/\W+/g, '_') : ''}.png`]);
  console.log(shot, `${Date.now() - t0} ms`);
}
await browser.close();
server.close();
