// Cuts a 5 s clip of the live preview out of each BrowserStack session video, with the device written on
// it, plus one reel of all of them back to back and a contact sheet per video to check the cut by eye.
// Needs ffmpeg. Reads what browserstack.mjs wrote.
//
//   node lab/matrix/clips.mjs --out out
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const OUT = resolve(arg('out', 'out'));
const BS = join(OUT, 'browserstack');
const CLIPS = join(OUT, 'clips');
mkdirSync(CLIPS, { recursive: true });
const FONT = [
  '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
  '/System/Library/Fonts/Supplemental/Arial Bold.ttf',
].find(existsSync);
// The preview runs 10 s; the clip starts 2.5 s in, so the cut can be 2.5 s off either way and still show it.
const LEAD = 2.5;
const LENGTH = 5;
// Every clip the same size, so the reel can join them.
const W = 360;
const H = 720;

const { results } = JSON.parse(readFileSync(join(BS, 'sessions.json'), 'utf8'));
const ff = (args) =>
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], {
    stdio: ['ignore', 'inherit', 'inherit'],
  });
// ffmpeg's analysis filters write to stdout and stderr; both are wanted.
const run = (args) => {
  const r = spawnSync('ffmpeg', ['-hide_banner', ...args], { encoding: 'utf8', maxBuffer: 256 * 1048576 });
  return `${r.stdout ?? ''}\n${r.stderr ?? ''}`;
};
const duration = (file) =>
  Number(
    execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], {
      encoding: 'utf8',
    }).trim(),
  );
// drawtext's own escaping: backslash, colon, quote and percent.
const text = (s) => s.replace(/\\/g, '\\\\\\\\').replace(/:/g, '\\:').replace(/'/g, '\u2019').replace(/%/g, '\\%');

const made = [];
const notes = [];
for (const r of results.sort((a, b) => a.label.localeCompare(b.label))) {
  try {
    cut(r);
  } catch (e) {
    notes.push(`${r.label}: FAILED ${String(e.message ?? e).split('\n')[0]}`);
  }
  console.log(notes[notes.length - 1]);
}

function cut(r) {
  const video = r.video && join(BS, r.video);
  if (!video || !existsSync(video)) {
    notes.push(`${r.label}: no session video`);
    return;
  }
  const length = duration(video);
  // The recording's clock is not the session's (it drops and repeats frames), so the preview is found in
  // the picture itself: the story's light page makes the screen much brighter for the 10 s it plays.
  // Which bright stretch is the preview: see below.
  const stats = run([
    '-i',
    video,
    '-vf',
    `scale=64:-2,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-`,
    '-f',
    'null',
    '-',
  ]);
  const samples = [];
  let at = null;
  for (const line of stats.split('\n')) {
    const t = /pts_time:([\d.]+)/.exec(line);
    if (t) at = Number(t[1]);
    const y = /YAVG=([\d.]+)/.exec(line);
    if (y && at != null) samples.push({ t: at, y: Number(y[1]) });
  }
  // A recording only has a frame when the screen changes, so a playing preview has many more frames than
  // the rest; weigh each frame by how long it stays on screen to find what the bench's dark page looks like.
  const timed = samples.map((x, i) => ({ y: x.y, w: (samples[i + 1]?.t ?? length) - x.t })).sort((a, b) => a.y - b.y);
  // The darker quarter: a phone can spend more than half its recording on a bright home screen.
  const half = timed.reduce((a, x) => a + x.w, 0) / 4;
  let median = 0;
  for (let acc = 0, i = 0; i < timed.length; i++) {
    acc += timed[i].w;
    if (acc >= half) {
      median = timed[i].y;
      break;
    }
  }
  // Bright stretches: a frame stays on screen until the next one, so a stretch ends at its first dark frame.
  // The preview plays for 10 s (a little more on Remotion); the phone's home screen and the browser's start
  // page before the bench can be bright for longer or shorter, so the stretch nearest 10 s is the preview.
  const PREVIEW = 10;
  let best = null;
  let cur = null;
  for (let i = 0; i < samples.length; i++) {
    const bright = samples[i].y > median + 25;
    if (bright && !cur) cur = { from: samples[i].t };
    if (cur && (!bright || i === samples.length - 1)) {
      cur.to = bright ? length : samples[i].t;
      const off = (x) => Math.abs(x.to - x.from - PREVIEW);
      if (cur.to - cur.from >= 3 && (!best || off(cur) < off(best))) best = cur;
      cur = null;
    }
  }
  let start;
  if (best && best.to - best.from >= 3) {
    // A second in, once the story is moving, and never past the end of the bright stretch.
    start = Math.max(best.from, Math.min(best.from + 1, best.to - LENGTH));
    notes.push(`${r.label}: preview on screen ${best.from.toFixed(1)}–${best.to.toFixed(1)} s of the recording`);
  } else {
    // No bright stretch: count back from the end of the recording, which is when the session ended.
    start =
      r.previewStartedAt && r.endedAt ? length - (r.endedAt - r.previewStartedAt) / 1000 + LEAD : length - LENGTH - 3;
    notes.push(
      `${r.label}: preview NOT found in the picture (median ${median.toFixed(0)}), clip timed from the session instead`,
    );
  }
  start = Math.max(0, Math.min(start, length - LENGTH));
  // An Android recording shows the phone in the middle of a wider black frame: keep the phone, as it
  // stands while the clip plays (limit 24: video black is 16, the bench's dark page is brighter).
  const crops = [
    ...run([
      '-ss',
      start.toFixed(2),
      '-t',
      String(LENGTH),
      '-i',
      video,
      '-vf',
      'cropdetect=limit=24:round=2:reset=0',
      '-f',
      'null',
      '-',
    ]).matchAll(/crop=(\d+:\d+:\d+:\d+)/g),
  ];
  const crop = crops.length ? `crop=${crops[crops.length - 1][1]},` : '';
  const ios = /^iphone|^ipad/i.test(r.device ?? '');
  const caption = `${r.device} · ${ios ? 'iOS' : 'Android'} ${String(r.osVersion ?? r.os).replace(/\.0$/, '')} · ${ios ? 'Safari' : 'Chrome'}${r.engines !== 'ours' ? ` · ${r.engines}` : ''}`;
  const draw = `drawtext=${FONT ? `fontfile='${FONT}':` : ''}text='${text(caption)}':fontsize=14:fontcolor=white:box=1:boxcolor=black@0.65:boxborderw=8:x=(w-tw)/2:y=h-th-18`;
  const clip = join(CLIPS, `${r.label}.mp4`);
  ff([
    // Seeking after the input decodes up to the cut: slower, but a recording with gaps in its
    // timestamps (Pixel 9) came out empty when seeking before it.
    '-i',
    video,
    '-ss',
    start.toFixed(2),
    '-t',
    String(LENGTH),
    '-vf',
    `${crop}scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=30,${draw}`,
    '-an',
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-crf',
    '23',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    clip,
  ]);
  // One frame a second with its time, to see where the preview really is in the recording.
  ff([
    '-i',
    video,
    '-vf',
    `${crop}drawtext=${FONT ? `fontfile='${FONT}':` : ''}text='%{pts\\:flt}':fontsize=40:fontcolor=yellow:box=1:boxcolor=black:x=10:y=10,fps=1,scale=160:-2,tile=10x${Math.ceil(length / 10)}`,
    '-frames:v',
    '1',
    join(CLIPS, `${r.label}-sheet.png`),
  ]);
  // The clip itself, one frame a second, to check it by eye.
  ff(['-i', clip, '-vf', `fps=1,scale=180:-2,tile=5x1`, '-frames:v', '1', join(CLIPS, `${r.label}-clip.png`)]);
  made.push(clip);
  notes.push(`${r.label}: video ${length.toFixed(1)} s, clip from ${start.toFixed(1)} s (${caption})`);
}

if (made.length) {
  ff([
    ...made.flatMap((c) => ['-i', c]),
    '-filter_complex',
    `${made.map((_, i) => `[${i}:v]`).join('')}concat=n=${made.length}:v=1:a=0[v]`,
    '-map',
    '[v]',
    '-c:v',
    'libx264',
    '-crf',
    '23',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    join(CLIPS, 'all-devices.mp4'),
  ]);
}
writeFileSync(join(CLIPS, 'clips.txt'), notes.join('\n') + '\n');
console.log(notes.join('\n'));
