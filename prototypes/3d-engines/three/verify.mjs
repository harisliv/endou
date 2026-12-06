// node verify.mjs <file.mp4> <out-prefix> [seconds...]
// Decodes every frame of an MP4 in the installed Chrome (WebCodecs via Mediabunny), reports what it
// found, and saves the frames at the asked seconds as PNGs.
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

const [file, prefix, ...seconds] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
const serve = { 'mb.mjs': [readFileSync(new URL('./node_modules/mediabunny/dist/bundles/mediabunny.mjs', import.meta.url)), 'text/javascript'], 'v.mp4': [readFileSync(file), 'video/mp4'], '': ['<!doctype html>', 'text/html'] };
await page.route('https://verify.test/**', (route) => {
  const [body, contentType] = serve[new URL(route.request().url()).pathname.slice(1)];
  return route.fulfill({ body, contentType });
});
await page.goto('https://verify.test/');
const result = await page.evaluate(async (frames) => {
  const { ALL_FORMATS, BlobSource, Input, VideoSampleSink } = await import('https://verify.test/mb.mjs');
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(await (await fetch('v.mp4')).blob()) });
  const track = await input.getPrimaryVideoTrack();
  const canvas = new OffscreenCanvas(54, 96);
  const g = canvas.getContext('2d', { willReadFrequently: true });
  let decoded = 0;
  let identical = 0;
  let last = null;
  const pngs = {};
  for await (const sample of new VideoSampleSink(track).samples()) {
    sample.draw(g, 0, 0, 54, 96);
    const hash = g.getImageData(0, 0, 54, 96).data.join();
    if (hash === last) identical++;
    last = hash;
    if (frames.includes(decoded)) {
      const full = new OffscreenCanvas(sample.displayWidth, sample.displayHeight);
      sample.draw(full.getContext('2d'), 0, 0);
      const bytes = new Uint8Array(await (await full.convertToBlob()).arrayBuffer());
      let s = '';
      for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      pngs[decoded] = btoa(s);
    }
    decoded++;
    sample.close();
  }
  return {
    codec: await track.getCodecParameterString(),
    width: await track.getDisplayWidth(),
    height: await track.getDisplayHeight(),
    seconds: await input.computeDuration(),
    decoded,
    identicalToPrevious: identical,
    pngs,
  };
}, seconds.map((s) => Math.round(s * 30)));
await browser.close();
const { pngs, ...info } = result;
for (const [frame, data] of Object.entries(pngs)) writeFileSync(`${prefix}-${frame / 30}s.png`, Buffer.from(data, 'base64'));
console.log(JSON.stringify(info));
