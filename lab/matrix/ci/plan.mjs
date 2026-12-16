// What this run of engine-matrix.yml has to do: the job matrices for the tags in the commit message, and
// what each job must report back (expected.json, which lab/matrix/gate.mjs holds the results against).
//
//   MESSAGE='… [win] [android]' node lab/matrix/ci/plan.mjs <expected.json>
//
// Prints GitHub Actions outputs (name=json), one matrix per job.
import { readFileSync, writeFileSync } from 'node:fs';

const message = process.env.MESSAGE ?? '';
const has = (...tags) => tags.some((t) => message.includes(`[${t}]`));
const list = (file) =>
  readFileSync(file, 'utf8')
    .split('\n')
    .map((l) => l.replace(/(^|\s)#.*/, '').trim())
    .filter(Boolean);
const stories = list('lab/matrix/ci/stories.txt').map((l) => l.split(/\s+/)[0]);

// macOS minutes cost 10× and every job boots a simulator, so a job takes as many stories as fit comfortably
// under its timeout (about 10 minutes a story in `macos`; all 12 in one `capacitor-ios` job ran past an hour).
// Chunks are kept even.
const chunks = (max) => {
  const n = Math.ceil(stories.length / max);
  const size = Math.ceil(stories.length / n);
  return Array.from({ length: n }, (_, i) => stories.slice(i * size, (i + 1) * size)).filter((c) => c.length);
};

const TESTS = ['load', 'startup', 'checks', 'export', 'playback', 'stills', 'fonts'];
const expected = [];
const expect = (targets, tests = TESTS) => {
  for (const target of targets) expected.push({ target, stories, tests });
};
const out = { windows: [], macos: [], android: [], 'capacitor-ios': [], 'capacitor-android': [] };

if (has('all', 'win')) {
  out.windows = stories.map((story) => ({ story }));
  expect(['win-chrome', 'win-edge', 'win-firefox']);
}
if (has('all', 'mac')) {
  out.macos = chunks(5).map((c, i) => ({ shard: i + 1, stories: c.join(' ') }));
  expect(['mac-safari', 'mac-chrome', 'mac-firefox', 'ios-sim-safari', 'ios-shell-http', 'ios-shell-capacitor']);
}
if (has('all', 'mac', 'cap-ios')) {
  // The app's own checks (demo, sign-in, Strava) run once, in the first shard.
  out['capacitor-ios'] = chunks(4).map((c, i) => ({ shard: i + 1, stories: c.join(' '), app: i ? 0 : 1 }));
  expect(['ios-capacitor']);
}
// [android-34] is the Android 14 jobs alone: the emulator whose failures are all in known-limits.txt.
const apis = has('all', 'android') ? [34, 36] : has('android-34') ? [34] : [];
for (const api of apis) {
  out.android.push(...stories.map((story) => ({ api, story })));
  expect([`android-${api}-chrome`, `android-${api}-webview`]);
}
const capApis = has('all', 'android', 'cap-android') ? [34, 36] : has('android-34') ? [34] : [];
for (const api of capApis) {
  out['capacitor-android'].push({ api, story: 'app' }, ...stories.map((story) => ({ api, story })));
  expect([`android${api === 34 ? 14 : 16}-capacitor`]);
}

// Real devices: one job, one session per device, the whole story list inside it.
if (has('phones', 'phones-virtual', 'phones-cap')) {
  const devices = list(has('phones', 'phones-cap') ? 'lab/matrix/ci/phones.txt' : 'lab/matrix/ci/phones-virtual.txt');
  // A phone names itself, so the gate counts the targets that match.
  expected.push({
    target: has('phones-cap') ? 'phone-*-capacitor' : 'phone-*',
    count: devices.length,
    stories,
    tests: TESTS,
  });
}
if (has('bs')) {
  const phones = list('lab/matrix/ci/browserstack.txt').map((l) => l.split('|')[0].trim());
  expect(phones, ['load', 'startup', 'export', 'playback', 'stills']);
}

writeFileSync(process.argv[2], JSON.stringify(expected, null, 1));
for (const [job, matrix] of Object.entries(out)) console.log(`${job}=${JSON.stringify(matrix)}`);
