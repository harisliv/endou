// Cuts a 5 s clip of the live preview out of each BrowserStack session video, with the device written on
// it, plus one reel of all of them back to back and a contact sheet per video to check the cut by eye.
// Needs ffmpeg. Reads what browserstack.mjs wrote.
//
//   node lab/matrix/clips.mjs --out out
import { execFileSync } from 'node:child_process';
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
const FONT = ['/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/System/Library/Fonts/Supplemental/Arial Bold.ttf'].find(existsSync);
// The preview runs 10 s; the clip starts 2.5 s in, so the cut can be 2.5 s off either way and still show it.
const LEAD = 2.5;
const LENGTH = 5;
// Every clip the same size, so the reel can join them.
const W = 360;
const H = 720;

const { results } = JSON.parse(readFileSync(join(BS, 'sessions.json'), 'utf8'));
const ff = (args) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: ['ignore', 'inherit', 'inherit'] });
const duration = (file) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' }).trim());
// drawtext's own escaping: backslash, colon, quote and percent.
const text = (s) => s.replace(/\\/g, '\\\\\\\\').replace(/:/g, '\\:').replace(/'/g, '\u2019').replace(/%/g, '\\%');

const made = [];
const notes = [];
for (const r of results.sort((a, b) => a.label.localeCompare(b.label))) {
  const video = r.video && join(BS, r.video);
  if (!video || !existsSync(video)) {
    notes.push(`${r.label}: no session video`);
    continue;
  }
  const length = duration(video);
  // The recording runs until the session is ended, so its end is the anchor: count back from there.
  let start = r.previewStartedAt && r.endedAt ? length - (r.endedAt - r.previewStartedAt) / 1000 + LEAD : null;
  if (start == null || !Number.isFinite(start)) {
    notes.push(`${r.label}: no preview start, clip taken ${LENGTH + 3} s before the end`);
    start = length - LENGTH - 3;
  }
  start = Math.max(0, Math.min(start, length - LENGTH));
  const ios = /^iphone|^ipad/i.test(r.device ?? '');
  const caption = `${r.device} · ${ios ? 'iOS' : 'Android'} ${String(r.osVersion ?? r.os).replace(/\.0$/, '')} · ${ios ? 'Safari' : 'Chrome'}${r.engines !== 'ours' ? ` · ${r.engines}` : ''}`;
  const draw = `drawtext=${FONT ? `fontfile='${FONT}':` : ''}text='${text(caption)}':fontsize=18:fontcolor=white:box=1:boxcolor=black@0.65:boxborderw=8:x=(w-tw)/2:y=h-th-18`;
  const clip = join(CLIPS, `${r.label}.mp4`);
  ff([
    '-ss', start.toFixed(2), '-i', video, '-t', String(LENGTH),
    '-vf', `scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=30,${draw}`,
    '-an', '-c:v', 'libx264', '-preset', 'medium', '-crf', '23', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', clip,
  ]);
  // One frame a second with its time, to see where the preview really is in the recording.
  ff(['-i', video, '-vf', `drawtext=${FONT ? `fontfile='${FONT}':` : ''}text='%{pts\\:flt}':fontsize=40:fontcolor=yellow:box=1:boxcolor=black:x=10:y=10,fps=1,scale=160:-2,tile=10x${Math.ceil(length / 10)}`, '-frames:v', '1', join(CLIPS, `${r.label}-sheet.png`)]);
  made.push(clip);
  notes.push(`${r.label}: video ${length.toFixed(1)} s, clip from ${start.toFixed(1)} s (${caption})`);
}

if (made.length) {
  ff([...made.flatMap((c) => ['-i', c]), '-filter_complex', `${made.map((_, i) => `[${i}:v]`).join('')}concat=n=${made.length}:v=1:a=0[v]`, '-map', '[v]', '-c:v', 'libx264', '-crf', '23', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(CLIPS, 'all-devices.mp4')]);
}
writeFileSync(join(CLIPS, 'clips.txt'), notes.join('\n') + '\n');
console.log(notes.join('\n'));
