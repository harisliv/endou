// Runs the bench on BrowserStack Automate's real phones, a few at a time, and ends every session the
// moment the bench is done. No dependencies: it speaks W3C WebDriver over fetch to BrowserStack's hub.
// The server (server.mjs) must already be running with the same --out and be reachable from the phones
// at --base (a public https tunnel, so the page is a secure context and has WebCodecs).
//
//   BROWSERSTACK_USERNAME=… BROWSERSTACK_ACCESS_KEY=… \
//   node lab/matrix/browserstack.mjs --list lab/matrix/ci/browserstack.txt --base https://….trycloudflare.com --out out
//
// Each list line:  label | device | os version | browser | engines | hard limit in seconds
// A phone gets one session and runs every story in lab/matrix/ci/stories.txt in it, one page after another,
// as <label>~<story>. Only the first story gets the encoder probe, the live preview (the clip is cut from
// it) and the MP4 upload; the rest stop at what the gate needs, because device minutes are scarce.
// The bench's results come back through its POSTs to the server; the page's own copy of them
// (window.__bench) is read over WebDriver as well, and fills in whatever the POSTs did not deliver.
// The free plan is a fixed number of device minutes, so a session ends as soon as the bench says "done",
// stops reporting for too long, or reaches its hard limit, whichever comes first.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const LIST = arg('list', 'lab/matrix/ci/browserstack.txt');
const BASE = arg('base', null);
const OUT = resolve(arg('out', 'out'));
const PARALLEL = Number(arg('parallel', 5));
// Device seconds this run may start sessions within (as this runner counts them); the list is cut off there.
const BUDGET = Number(arg('budget', process.env.BS_BUDGET ?? 2400));
const LOCAL_ID = arg('local-id', null); // set when the phones come in through BrowserStack Local instead
const QUERY = arg('query', 'preview=10&limit=90');
const FIRST_TESTS = 'encoders,startup,export,playback,stills,preview,upload';
const TESTS = 'startup,export,playback,stills';
const stories = readFileSync(process.env.STORIES_FILE ?? 'lab/matrix/ci/stories.txt', 'utf8')
  .split('\n')
  .map((l) => l.trim())
  .filter((l) => l && !l.startsWith('#'))
  .map((l) => {
    const [name, query = ''] = l.split(/\s+/);
    return { name, query };
  });
const BUILD = arg('build', `endou engine ${process.env.GITHUB_RUN_ID ?? new Date().toISOString().slice(0, 16)}`);
const USER = process.env.BROWSERSTACK_USERNAME;
const KEY = process.env.BROWSERSTACK_ACCESS_KEY;
if (!USER || !KEY) throw new Error('BROWSERSTACK_USERNAME and BROWSERSTACK_ACCESS_KEY are needed');
if (!BASE && !LOCAL_ID) throw new Error('--base or --local-id is needed');
const AUTH = `Basic ${Buffer.from(`${USER}:${KEY}`).toString('base64')}`;
const HUB = process.env.BS_HUB ?? 'https://hub.browserstack.com/wd/hub';
const API = process.env.BS_API ?? 'https://api.browserstack.com/automate';
mkdirSync(join(OUT, 'browserstack'), { recursive: true });

const say = (label, text) => console.log(`${new Date().toISOString().slice(11, 19)} [${label}] ${text}`);

async function call(method, url, body, timeoutMs = 120_000) {
  const res = await fetch(url, {
    method,
    headers: { Authorization: AUTH, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* not JSON */
  }
  if (!res.ok)
    throw new Error(
      `${method} ${url.replace(/\/session\/[^/]+/, '/session/…')} → ${res.status} ${(json?.value?.message ?? text).slice(0, 400)}`,
    );
  return json;
}

// ---------- the list ----------

const devices = readFileSync(LIST, 'utf8')
  .split('\n')
  .map((l) => l.replace(/#.*/, '').trim())
  .filter(Boolean)
  .map((l) => {
    const [label, device, os, browser, engines, limit, query] = l.split('|').map((s) => s.trim());
    // A line's own query settings win over the common ones (a slower engine's export limit, say).
    const q = new URLSearchParams(QUERY);
    for (const [k, v] of new URLSearchParams(query ?? '')) q.set(k, v);
    return {
      label,
      device,
      os,
      browser,
      engines: engines || 'ours',
      limit: Number(limit || 240),
      query: q.toString().replaceAll('%2C', ','),
    };
  });

// ---------- what the server already received ----------

function serverMessages(label) {
  const file = join(OUT, 'results.jsonl');
  if (!existsSync(file)) return [];
  const out = [];
  for (const l of readFileSync(file, 'utf8').split('\n')) {
    if (!l.includes(`"label":${JSON.stringify(label)}`)) continue;
    try {
      out.push(JSON.parse(l));
    } catch {
      /* a line still being written */
    }
  }
  return out;
}
const key = (m) => [m.id, m.engine, m.test, m.phase, m.state, m.percent, m.at].join('|');

// ---------- one phone ----------

const live = new Set();

async function runOne(d) {
  const ios = /^iphone|^ipad/i.test(d.device);
  const base = LOCAL_ID ? (ios ? 'http://bs-local.com:8799' : 'http://localhost:8799') : BASE;
  const runs = stories.map((s, i) => {
    const q = new URLSearchParams(s.query);
    for (const [k, v] of new URLSearchParams(d.query)) q.set(k, v);
    if (!q.has('tests')) q.set('tests', i ? TESTS : FIRST_TESTS);
    const label = `${d.label}~${s.name}`;
    return {
      name: s.name,
      label,
      url: `${base}/index.html?auto=1&label=${encodeURIComponent(label)}&engines=${d.engines}&${q.toString().replaceAll('%2C', ',')}`,
      polled: [],
      tests: q.get('tests').split(','),
      reason: null,
    };
  });
  const result = {
    ...d,
    sessionId: null,
    outcome: 'not started',
    reason: null,
    polled: 0,
    posted: 0,
    seconds: null,
    error: null,
  };
  let session = null;
  const t0 = Date.now();
  try {
    const caps = {
      browserName: d.browser,
      'bstack:options': {
        deviceName: d.device,
        osVersion: d.os,
        realMobile: 'true',
        local: LOCAL_ID ? 'true' : 'false',
        ...(LOCAL_ID ? { localIdentifier: LOCAL_ID } : {}),
        projectName: 'endou engine',
        buildName: BUILD,
        sessionName: d.label,
        idleTimeout: 90,
        consoleLogs: 'verbose',
        video: true,
        deviceOrientation: 'portrait',
      },
    };
    say(d.label, `asking for ${d.device} (${d.os}, ${d.browser})`);
    let created;
    for (let attempt = 1; ; attempt++) {
      try {
        created = await call(
          'POST',
          `${HUB}/session`,
          { capabilities: { alwaysMatch: caps, firstMatch: [{}] } },
          600_000,
        );
        break;
      } catch (e) {
        if (attempt >= 2) throw e;
        say(d.label, `no session (${e.message}); one more try in 20 s`);
        await new Promise((r) => setTimeout(r, 20_000));
      }
    }
    session = created.value.sessionId;
    result.sessionId = session;
    live.add(session);
    const started = Date.now();
    say(d.label, `session ${session} after ${Math.round((started - t0) / 1000)} s`);
    const wd = (method, path, body, ms) => call(method, `${HUB}/session/${session}${path}`, body, ms);

    for (const run of runs) {
      say(d.label, `opening ${run.url}`);
      // Opening the page waits for its load; the bench starts itself from there.
      await wd('POST', '/url', { url: run.url }, 90_000).catch((e) => say(d.label, `open: ${e.message}`));

      const offsets = new Map(); // page load → how many of its messages were read
      let lastNews = Date.now();
      let lastCount = 0;
      let done = false;
      let errors = 0;
      let over = false;
      // A bench that has said nothing for this long is stuck: the export has its own limit in the query.
      const quiet = (Number(new URL(run.url).searchParams.get('limit') ?? 150) + 40) * 1000;
      while (!done) {
        await new Promise((r) => setTimeout(r, 4000));
        if (Date.now() - started > d.limit * 1000) {
          run.reason = `hard limit ${d.limit} s`;
          over = true;
          break;
        }
        try {
          const v = (
            await wd(
              'POST',
              '/execute/sync',
              {
                script:
                  'const b = window.__bench; if (!b) return null; const from = (arguments[0] || {})[b.page] || 0; return { page: b.page, msgs: b.log.slice(from), done: b.done, now: Date.now() };',
                args: [Object.fromEntries(offsets)],
              },
              60_000,
            )
          ).value;
          errors = 0;
          // The phone's clock against this runner's, to place the page's own times on the session's video.
          if (v?.now) result.clockOffset = v.now - Date.now();
          if (v) {
            offsets.set(v.page, (offsets.get(v.page) ?? 0) + v.msgs.length);
            // The previous story's page can still answer while this one loads.
            const own = v.msgs.filter((m) => m.label === run.label);
            run.polled.push(...own);
            if (v.done && own.some((m) => m.id === 'done')) done = true;
          }
        } catch (e) {
          // A page that is navigating cannot answer; a dead session never will.
          if (++errors >= 6 || /session.*(not|no longer)|invalid session|terminated/i.test(e.message)) {
            run.reason = `WebDriver: ${e.message}`;
            over = true;
            break;
          }
        }
        const posted = serverMessages(run.label);
        if (posted.some((m) => m.id === 'done')) done = true;
        const count = run.polled.length + posted.length;
        if (count !== lastCount) {
          lastCount = count;
          lastNews = Date.now();
        } else if (Date.now() - lastNews > (count ? quiet : 75_000)) {
          run.reason = count ? `no news for ${Math.round(quiet / 1000)} s` : 'the bench never reported';
          break;
        }
      }
      if (done) run.reason = 'done';
      // What the page shows when it ends, for a story that did not finish.
      else {
        try {
          const shot = (await wd('GET', '/screenshot', undefined, 30_000)).value;
          writeFileSync(join(OUT, 'browserstack', `${run.label}.png`), Buffer.from(shot, 'base64'));
        } catch {
          /* no screenshot */
        }
      }
      say(d.label, `${run.name}: ${run.reason}`);
      if (over) break;
    }
  } catch (e) {
    result.error = String(e.message ?? e);
    say(d.label, `ERROR ${result.error}`);
  } finally {
    if (session) {
      result.endedAt = Date.now();
      await call('DELETE', `${HUB}/session/${session}`, undefined, 60_000).catch((e) =>
        say(d.label, `end: ${e.message}`),
      );
      live.delete(session);
    }
  }
  result.seconds = Math.round((Date.now() - t0) / 1000);

  // Pass: every story exported a right file that plays back (and the first one's preview ran).
  const problems = [];
  for (const run of runs) {
    // Whatever the POSTs did not deliver comes from the page's own copy.
    const posted = serverMessages(run.label);
    const have = new Set(posted.map(key));
    const missing = run.polled.filter((m) => !have.has(key(m)));
    if (missing.length)
      appendFileSync(
        join(OUT, 'results.jsonl'),
        missing.map((m) => JSON.stringify({ t: m.at, via: 'webdriver', ...m })).join('\n') + '\n',
      );
    writeFileSync(
      join(OUT, 'browserstack', `${run.label}-polled.jsonl`),
      run.polled.map((m) => JSON.stringify(m)).join('\n') + '\n',
    );
    result.polled += run.polled.length;
    result.posted += posted.length;
    // When the live preview started, on this runner's clock: the clip of the session's video is cut there.
    const previewStart = (msgs) => msgs.find((m) => m.id === 'phase' && m.phase === 'preview' && m.state === 'start');
    const ps = previewStart(posted);
    const pp = previewStart(run.polled);
    result.previewStartedAt ??= ps?.t ?? (pp && result.clockOffset != null ? pp.at - result.clockOffset : null);

    const all = [...posted, ...missing];
    for (const engine of d.engines.split(',')) {
      const r = (test) => all.find((m) => m.id === 'result' && m.engine === engine && m.test === test);
      const what = `${run.name}: ${engine}:`;
      const exp = r('export');
      if (!exp) problems.push(`${what} no export result`);
      else if (!exp.ok) problems.push(`${what} export ${exp.error ?? JSON.stringify(exp.file)}`);
      const play = r('playback');
      if (exp?.ok && !play?.ok) problems.push(`${what} playback ${play?.error ?? 'missing'}`);
      const pre = r('preview');
      if (run.tests.includes('preview') && !pre?.ok) problems.push(`${what} preview ${pre?.error ?? 'missing'}`);
    }
    if (!all.some((m) => m.id === 'done'))
      problems.push(`${run.name}: did not finish (${run.reason ?? result.error ?? 'not reached'})`);
  }
  result.reason = problems.length ? (result.error ?? problems[0]) : 'done';
  result.outcome = problems.length ? 'failed' : 'passed';
  result.problems = problems;

  if (result.sessionId) {
    await call('PUT', `${API}/sessions/${result.sessionId}.json`, {
      status: result.outcome,
      reason: (problems.join('; ') || 'bench done').slice(0, 250),
    }).catch((e) => say(d.label, `status: ${e.message}`));
  }
  say(
    d.label,
    `${result.outcome.toUpperCase()} in ${result.seconds} s (${result.posted} posted, ${result.polled} read over WebDriver)${problems.length ? `: ${problems.join('; ')}` : ''}`,
  );
  return result;
}

// ---------- afterwards: what BrowserStack billed, and its logs ----------

async function details(r) {
  if (!r.sessionId) return;
  try {
    const s = (await call('GET', `${API}/sessions/${r.sessionId}.json`)).automation_session;
    r.bsSeconds = s.duration ?? null;
    r.bsStatus = s.status;
    r.publicUrl = s.public_url ?? null;
    r.device = s.device;
    r.osVersion = s.os_version;
    // The links carry tokens; the files they point to are kept instead.
    const { video_url: videoUrl, public_url: _p, ...kept } = s;
    writeFileSync(join(OUT, 'browserstack', `${r.label}-session.json`), JSON.stringify(kept, null, 1));
    // BrowserStack records every session; the video is ready a little after the session ends.
    for (let i = 0; videoUrl && i < 12; i++) {
      try {
        const res = await fetch(videoUrl, { signal: AbortSignal.timeout(60_000) });
        if (res.ok && /video/.test(res.headers.get('content-type') ?? '')) {
          writeFileSync(join(OUT, 'browserstack', `${r.label}-video.mp4`), Buffer.from(await res.arrayBuffer()));
          r.video = `${r.label}-video.mp4`;
          break;
        }
      } catch {
        /* not ready */
      }
      await new Promise((ok) => setTimeout(ok, 10_000));
    }
    for (const [name, url] of [
      ['console', s.browser_console_logs_url],
      ['appium', s.appium_logs_url],
      ['selenium', s.logs],
    ]) {
      if (!url) continue;
      try {
        const res = await fetch(url, {
          headers: /browserstack\.com\//.test(url) ? { Authorization: AUTH } : {},
          signal: AbortSignal.timeout(30_000),
        });
        if (res.ok)
          writeFileSync(join(OUT, 'browserstack', `${r.label}-${name}.log`), Buffer.from(await res.arrayBuffer()));
      } catch {
        /* a log that is not ready yet */
      }
    }
  } catch (e) {
    r.detailsError = String(e.message ?? e);
  }
}

// Never leave a phone running: a cancelled job ends its sessions first.
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    console.log(`${signal}: ending ${live.size} session(s)`);
    await Promise.all([...live].map((s) => call('DELETE', `${HUB}/session/${s}`, undefined, 20_000).catch(() => {})));
    process.exit(1);
  });
}

console.log(`${devices.length} phone(s), ${PARALLEL} at a time, build "${BUILD}"`);
const results = [];
const running = new Map();
let next = 0;
await Promise.all(
  Array.from({ length: Math.min(PARALLEL, devices.length) }, async () => {
    while (next < devices.length) {
      const d = devices[next++];
      // Sessions still running count at their hard limit, so the budget holds whatever they do.
      const spent =
        results.reduce((a, r) => a + (r.seconds ?? 0), 0) + [...running.values()].reduce((a, x) => a + x, 0);
      if (spent + d.limit > BUDGET) {
        say(d.label, `skipped: ${spent} s spent or held of a ${BUDGET} s budget`);
        results.push({ ...d, outcome: 'skipped', problems: ['over the device-time budget'] });
        continue;
      }
      running.set(d.label, d.limit);
      results.push(await runOne(d));
      running.delete(d.label);
    }
  }),
);
// The session's duration is only final a little after it ends.
await new Promise((r) => setTimeout(r, 10_000));
await Promise.all(results.map(details));

const total = results.reduce((a, r) => a + (r.bsSeconds ?? 0), 0);
writeFileSync(
  join(OUT, 'browserstack', 'sessions.json'),
  JSON.stringify({ build: BUILD, totalSeconds: total, results }, null, 1),
);
let md = `### BrowserStack real devices (${BUILD})\n\n| target | device | outcome | BrowserStack time | why |\n|---|---|---|---|---|\n`;
for (const r of results.sort((a, b) => a.label.localeCompare(b.label))) {
  md += `| ${r.label} | ${r.device} ${r.os} ${r.browser} | ${r.outcome} | ${r.bsSeconds ?? '–'} s | ${(r.problems ?? []).join('; ') || r.error || ''} |\n`;
}
md += `\nDevice time this run: **${total} s (${(total / 60).toFixed(1)} min)**\n`;
writeFileSync(join(OUT, 'browserstack', 'sessions.md'), md);
console.log(md);
