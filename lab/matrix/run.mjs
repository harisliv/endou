// Opens the bench in one browser, waits for it to finish, and samples the browser's memory meanwhile.
// The server (server.mjs) must already be running with the same --out.
//
//   node lab/matrix/run.mjs --label mac-chrome --out out --match "Google Chrome" -- <command to open the URL…>
//
// "{url}" in the command is replaced by the bench URL. --match is a regular expression on process names;
// the resident memory of every matching process is added up once a second (out/memory-<label>.jsonl).
// --browser-log <file> sends the browser's output to <file> instead of ours and runs it in its own process group,
// which is killed whole at the end (TERM, then KILL after 5 s), so no helper process outlives the run or keeps
// our output open (lab/matrix/compare.sh).
import { spawn, execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, openSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const split = process.argv.indexOf('--');
const opts = process.argv.slice(2, split < 0 ? undefined : split);
const command = split < 0 ? [] : process.argv.slice(split + 1);
const arg = (name, fallback) => {
  const i = opts.indexOf(`--${name}`);
  return i >= 0 ? opts[i + 1] : fallback;
};
const label = arg('label', 'manual');
const OUT = resolve(arg('out', 'out'));
const port = arg('port', '8799');
const host = arg('host', 'localhost');
const timeoutMs = Number(arg('timeout', 900)) * 1000;
const match = arg('match', null);
const extra = arg('query', '');
// The page to open: the bench by default; the web app check opens its probe (lab/app-check/probe.html).
const page = arg('path', 'index.html');
// For Android: add up the memory of the device's processes whose names match, through adb.
const adbMatch = arg('adb-match', null);
const browserLog = arg('browser-log', null);
const url = `http://${host}:${port}/${page}?auto=1&label=${encodeURIComponent(label)}${extra ? `&${extra}` : ''}`;

function rssMB(pattern) {
  try {
    if (process.platform === 'win32') {
      const out = execFileSync(
        'powershell',
        [
          '-NoProfile',
          '-Command',
          `(Get-Process | Where-Object { $_.ProcessName -match '${pattern}' } | Measure-Object WorkingSet64 -Sum).Sum`,
        ],
        { encoding: 'utf8' },
      );
      return Math.round(Number(out.trim() || 0) / 1048576);
    }
    const out = execFileSync('ps', ['-axo', 'rss=,comm='], { encoding: 'utf8', maxBuffer: 16 * 1048576 });
    const re = new RegExp(pattern, 'i');
    let kb = 0;
    for (const line of out.split('\n')) {
      const m = /^\s*(\d+)\s+(.*)$/.exec(line);
      if (m && re.test(m[2])) kb += Number(m[1]);
    }
    return Math.round(kb / 1024);
  } catch {
    return null;
  }
}

function adbRssMB(pattern) {
  try {
    const out = execFileSync('adb', ['shell', 'ps', '-A', '-o', 'RSS,NAME'], {
      encoding: 'utf8',
      maxBuffer: 16 * 1048576,
    });
    const re = new RegExp(pattern, 'i');
    let kb = 0;
    for (const line of out.split('\n')) {
      const m = /^\s*(\d+)\s+(.*)$/.exec(line);
      if (m && re.test(m[2])) kb += Number(m[1]);
    }
    return Math.round(kb / 1024);
  } catch {
    return null;
  }
}

function finished() {
  const file = join(OUT, 'results.jsonl');
  if (!existsSync(file)) return false;
  return readFileSync(file, 'utf8')
    .split('\n')
    .some((l) => l.includes('"id":"done"') && l.includes(`"label":${JSON.stringify(label)}`));
}

console.log(`[${label}] ${url}`);
const logFd = browserLog ? openSync(browserLog, 'a') : null;
const child = command.length
  ? spawn(
      command[0],
      command.slice(1).map((a) => a.replaceAll('{url}', url)),
      browserLog ? { stdio: ['ignore', logFd, logFd], detached: true } : { stdio: 'inherit', detached: false },
    )
  : null;
let exited = false;
child?.on('exit', () => (exited = true));
child?.on('error', (e) => console.error(`[${label}] could not start: ${e.message}`));

const start = Date.now();
let ok = false;
while (Date.now() - start < timeoutMs) {
  await new Promise((r) => setTimeout(r, 1000));
  if (match || adbMatch)
    appendFileSync(
      join(OUT, `memory-${label}.jsonl`),
      JSON.stringify({ t: Date.now(), rssMB: adbMatch ? adbRssMB(adbMatch) : rssMB(match) }) + '\n',
    );
  if (finished()) {
    ok = true;
    break;
  }
}
console.log(`[${label}] ${ok ? 'finished' : 'TIMED OUT'} after ${Math.round((Date.now() - start) / 1000)} s`);
if (child && browserLog) {
  // The browser and every helper it started: TERM, then KILL whatever is left after 5 s.
  const group = (signal) => {
    try {
      process.kill(-child.pid, signal);
    } catch {
      /* already gone */
    }
  };
  group('SIGTERM');
  for (let i = 0; i < 50 && !exited; i++) await new Promise((r) => setTimeout(r, 100));
  group('SIGKILL');
} else {
  try {
    child?.kill();
  } catch {
    /* already gone */
  }
}
// A timeout is a result too ("did not finish"); the report says so. Never fail the job here.
process.exit(0);
