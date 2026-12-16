// Prints what lab/app-check/probe.html reported and fails unless every expected browser finished with all checks ok.
//
//   node lab/app-check/summary.mjs out win-chrome win-edge win-firefox
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const [out = 'out', ...labels] = process.argv.slice(2);
const file = join(out, 'results.jsonl');
const lines = existsSync(file)
  ? readFileSync(file, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((l) => JSON.parse(l))
  : [];
let failed = false;
for (const label of labels) {
  const mine = lines.filter((l) => l.label === label);
  const start = mine.find((l) => l.id === 'start');
  const done = mine.find((l) => l.id === 'done');
  console.log(`\n## ${label}${start ? `  (${start.userAgent})` : ''}`);
  for (const c of mine.filter((l) => l.id === 'check'))
    console.log(`${c.ok ? 'ok  ' : 'FAIL'} ${c.test}${c.detail ? `  ${c.detail}` : ''}`);
  if (done?.errors?.length) console.log(`page errors:\n  ${done.errors.join('\n  ')}`);
  if (!done) console.log('FAIL did not finish');
  if (!done?.ok) failed = true;
}
process.exit(failed ? 1 : 0);
