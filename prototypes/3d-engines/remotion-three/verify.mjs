// node verify.mjs: decodes every result video end to end, counts frames, and saves the screenshots of exported
// frames (2 s, 8 s, 14 s from the clear Chrome export; one rain frame from a rain export).
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import ffmpeg from 'ffmpeg-static';
import { RESULTS } from './server.mjs';

for (const name of ['chromium', 'firefox', 'webkit', 'chromium-rain']) {
  const file = join(RESULTS, `remotion-three-${name}.mp4`);
  if (!existsSync(file)) {
    console.log(name, 'no file');
    continue;
  }
  // -f null decodes every frame; the last progress line holds the count.
  const run = spawnSync(ffmpeg, ['-hide_banner', '-i', file, '-map', '0:v', '-f', 'null', '-'], { encoding: 'utf8' });
  const frames = [...run.stderr.matchAll(/frame=\s*(\d+)/g)].at(-1)?.[1];
  const stream = run.stderr.match(/Stream #0.*Video: (.*)/)?.[1];
  const duration = run.stderr.match(/Duration: ([\d:.]+)/)?.[1];
  const errors = run.stderr.split('\n').filter((l) => /error|invalid|corrupt/i.test(l));
  console.log(name, { frames, duration, stream, errors: errors.length });
}

const grab = (video, frame, out) => {
  if (!existsSync(video)) return;
  execFileSync(ffmpeg, ['-v', 'error', '-y', '-i', video, '-vf', `select=eq(n\\,${frame})`, '-frames:v', '1', join(RESULTS, out)]);
};
const clear = join(RESULTS, 'remotion-three-chromium.mp4');
grab(clear, 60, 'remotion-three-clear-02s.png');
grab(clear, 240, 'remotion-three-clear-08s.png');
grab(clear, 420, 'remotion-three-clear-14s.png');
grab(join(RESULTS, 'remotion-three-chromium-rain.mp4'), 252, 'remotion-three-rain.png');
