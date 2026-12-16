// Decides whether a matrix run passed, and writes the run's table: target × story, each cell ours and
// Remotion with their export times.
//
//   node lab/matrix/gate.mjs --expected plan/expected.json --known lab/matrix/ci/known-limits.txt --out gate.md <collected dir>…
//
// Fails (exit 1) when any test of ours that the plan expects failed or never reported, unless a line in
// known-limits.txt covers it. A story that reported nothing fails as `report`, so a job that timed out, crashed
// or never opened the page is as red as a broken export. Remotion is the reference: shown, never judged.
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

const args = process.argv.slice(2);
const take = (name) => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) throw new Error(`--${name} is needed`);
  return args.splice(i, 2)[1];
};
const expected = JSON.parse(readFileSync(take('expected'), 'utf8'));
const KNOWN = take('known');
const OUT = take('out');

const glob = (pattern) =>
  new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replaceAll('*', '.*')}$`);

const known = readFileSync(KNOWN, 'utf8')
  .split('\n')
  .map((l) => l.trim())
  .filter((l) => l && !l.startsWith('#'))
  .map((l) => {
    const f = l.split('|').map((s) => s.trim());
    if (f.length !== 6 || f.some((s) => !s)) throw new Error(`${KNOWN}: a line needs six fields: ${l}`);
    const [target, story, test, error, reason, link] = f;
    return { target: glob(target), story: glob(story), test, error, reason, link, used: 0 };
  });

// label → the messages it sent, from every collected results file.
const messages = new Map();
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (name === 'results.jsonl' || name === 'device-results.jsonl')
      for (const line of readFileSync(p, 'utf8').split('\n')) {
        let m;
        try {
          m = JSON.parse(line);
        } catch {
          continue;
        }
        if (!m?.label || m.id === 'frame') continue;
        if (!messages.has(m.label)) messages.set(m.label, []);
        messages.get(m.label).push(m);
      }
  }
};
for (const dir of args) if (existsSync(dir)) walk(dir);

const describe = (m) => {
  if (m.error || m.reason) return String(m.error || m.reason);
  if (m.test === 'export' && m.file) return `wrong file: ${JSON.stringify(m.file)}`;
  if (m.problems?.length) return m.problems.join('; ');
  if (m.failures?.length) return m.failures.join('; ');
  return 'failed without saying why';
};

const results = (ms, engine, test) => ms.filter((m) => m.id === 'result' && m.engine === engine && m.test === test);

/** What went wrong with ours in one label: [{ test, error }]. */
function failuresOf(ms, tests) {
  if (!ms.length) return [{ test: 'report', error: 'no results at all (the job or the page never got that far)' }];
  const out = [];
  for (const test of tests) {
    const rs = results(ms, 'ours', test);
    const bad = rs.find((m) => m.ok !== true);
    if (bad) {
      out.push({ test, error: describe(bad) });
      if (test === 'load') break; // nothing else can run
    } else if (!rs.length) {
      // There is no file to play back when the export failed; that is the export's failure.
      if (test === 'playback' && out.some((f) => f.test === 'export')) continue;
      out.push({ test, error: 'never reported (the run hung or was cut off before or during it)' });
      if (test === 'load') break;
    }
  }
  return out;
}

const esc = (s) => String(s).replace(/\s+/g, ' ').replaceAll('|', '\\|').slice(0, 400);
const seconds = (m) => (m?.ms ? ` ${(m.ms / 1000).toFixed(m.ms < 10_000 ? 1 : 0)} s` : '');

function remotionCell(ms) {
  const exp = results(ms, 'remotion', 'export')[0];
  if (exp) return exp.ok ? `✅${seconds(exp)}` : '❌';
  return ms.some((m) => m.engine === 'remotion') ? '❌' : '–';
}

const rows = new Map(); // target → story → cell
const failed = [];
const allowed = [];
const stories = [];
for (const e of expected) {
  for (const s of e.stories) if (!stories.includes(s)) stories.push(s);
  let targets = [e.target];
  if (e.count) {
    const re = glob(e.target);
    targets = [...new Set([...messages.keys()].map((l) => l.split('~')[0]).filter((t) => re.test(t)))].sort();
    if (targets.length < e.count)
      failed.push({ label: e.target, test: 'report', error: `${targets.length} of ${e.count} devices reported` });
  }
  for (const target of targets) {
    for (const story of e.stories) {
      const label = `${target}~${story}`;
      const ms = messages.get(label) ?? [];
      const bad = [];
      const ok = [];
      for (const f of failuresOf(ms, e.tests)) {
        const k = known.find(
          (k) =>
            k.target.test(target) && k.story.test(story) && k.test === f.test && (k.error === '*' || f.error.includes(k.error)),
        );
        if (k) {
          k.used++;
          ok.push({ label, ...f, reason: k.reason, link: k.link });
        } else bad.push({ label, ...f });
      }
      failed.push(...bad);
      allowed.push(...ok);
      const exp = results(ms, 'ours', 'export')[0];
      const ours = bad.length
        ? `❌ ${[...new Set(bad.map((f) => f.test))].join(', ')}`
        : ok.length
          ? `⚠️ ${[...new Set(ok.map((f) => f.test))].join(', ')}`
          : `✅${seconds(exp)}`;
      if (!rows.has(target)) rows.set(target, new Map());
      rows.get(target).set(story, `${ours}<br>R ${remotionCell(ms)}`);
    }
  }
}

let md = `## Engine matrix: ${failed.length ? `❌ ${failed.length} failure${failed.length > 1 ? 's' : ''} of ours` : expected.length ? '✅ ours passed' : 'no device targets in this run'}\n\n`;
if (rows.size) {
  md += 'First line of a cell: our engine, with its export time. Second line (R): Remotion, the reference, never judged. ⚠️: only known limits failed.\n\n';
  md += `| target | ${stories.join(' | ')} |\n|---|${stories.map(() => '---').join('|')}|\n`;
  for (const [target, cells] of rows) md += `| ${target} | ${stories.map((s) => cells.get(s) ?? '').join(' | ')} |\n`;
}
if (failed.length) {
  md += '\n### Failures\n\n| target~story | test | error |\n|---|---|---|\n';
  for (const f of failed) md += `| ${f.label} | ${f.test} | ${esc(f.error)} |\n`;
}
if (allowed.length) {
  md += '\n### Known limits (lab/matrix/ci/known-limits.txt)\n\n| target~story | test | error | why it is allowed |\n|---|---|---|---|\n';
  for (const f of allowed) md += `| ${f.label} | ${f.test} | ${esc(f.error)} | [${esc(f.reason)}](${f.link}) |\n`;
}
writeFileSync(OUT, md);
console.log(md);
process.exit(failed.length ? 1 : 0);
