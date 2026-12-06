// Screenshot of the preview page itself: node shot.mjs <browser> <out.png> <query> [width height]
import { launch } from './browsers.mjs';
import { serve } from './server.mjs';
import { dirname } from 'node:path';

const [browserName, out, query = '', w = '390', h = '844'] = process.argv.slice(2);
const server = await serve(dirname(out));
const browser = await launch(browserName);
const page = await browser.newPage({ viewport: { width: Number(w), height: Number(h) } });
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(m.type(), m.text().slice(0, 900)));
page.on('pageerror', (e) => console.log('pageerror:', e.message));
await page.goto(`${server.url}/?${query}`);
await page.waitForSelector('canvas');
await page.waitForTimeout(2500);
await page.screenshot({ path: out });
await browser.close();
server.close();
