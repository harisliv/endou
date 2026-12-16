// Turns what the matrix collected into one table.
//
//   node lab/matrix/summary.mjs --out <dir> [--dist apps/bench/dist] [--ref mac-chrome] <collected dir>…
//
// A label <target>~<story> is one story (lab/matrix/ci/stories.txt) on one target; its reference is
// <ref>~<story>. Remotion vs ours uses compare.mjs's tolerance: a frame fails when a cluster of touching
// differing 8×8 blocks reaches CLUSTER blocks or AREAS of the blocks differ (something moved or vanished).
//
// Each collected dir is searched for results.jsonl (written by server.mjs, frames already saved next to
// it) and device-results.jsonl (written on a phone by the Android shell, frames still inside). Writes
// <out>/summary.json, <out>/summary.md and side-by-side images for the look comparisons.
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { AREAS, CLUSTER, clusters } from './compare.mjs';
import { decodePng, difference, encodePng, sideBySide } from './png.mjs';

const args = process.argv.slice(2);
const take = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return fallback;
  const [, v] = args.splice(i, 2);
  return v;
};
const OUT = resolve(take('out', 'summary'));
const DIST = take('dist', null);
const REF = take('ref', null);
mkdirSync(OUT, { recursive: true });

const walk = (dir, hit, out = []) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, hit, out);
    else if (hit(name)) out.push(p);
  }
  return out;
};
const lines = (file) =>
  readFileSync(file, 'utf8')
    .split('\n')
    .filter(Boolean)
    .flatMap((l) => {
      try {
        return [JSON.parse(l)];
      } catch {
        return [];
      }
    });
const safe = (s) =>
  String(s)
    .replace(/[^\w.-]+/g, '_')
    .slice(0, 120);

// ---------- load ----------

/** label → { device, shell, messages[], frames: { 'ours-still-020': path }, memory[] } */
const targets = new Map();
const target = (label) => {
  if (!targets.has(label))
    targets.set(label, { label, device: null, shell: null, messages: [], frames: {}, memory: [] });
  return targets.get(label);
};

for (const root of args) {
  for (const file of walk(root, (n) => n === 'results.jsonl' || n === 'device-results.jsonl')) {
    const onDevice = basename(file) === 'device-results.jsonl';
    for (const m of lines(file)) {
      const t = target(m.label ?? 'unknown');
      if (m.shell) t.shell = m.shell;
      if (m.id === 'start') t.device = m.device;
      if (m.id === 'frame') {
        const key = `${safe(m.engine)}-${safe(m.kind)}-${String(m.frame).padStart(3, '0')}`;
        if (onDevice && typeof m.png === 'string') {
          const dir = join(OUT, 'frames', safe(t.label));
          mkdirSync(dir, { recursive: true });
          writeFileSync(join(dir, `${key}.png`), Buffer.from(m.png.split(',')[1] ?? '', 'base64'));
          t.frames[key] = join(dir, `${key}.png`);
        } else {
          const p = join(dirname(file), 'frames', safe(t.label), `${key}.png`);
          if (existsSync(p)) t.frames[key] = p;
        }
        continue;
      }
      // On a phone there is no server clock; the page's own clock orders the messages.
      t.messages.push({ ...m, t: m.t ?? m.at });
    }
  }
  for (const file of walk(root, (n) => /^memory-.*\.jsonl$/.test(n))) {
    target(basename(file).replace(/^memory-|\.jsonl$/g, '')).memory.push(...lines(file));
  }
}

// ---------- download sizes ----------

const gz = new Map();
function gzBytes(name) {
  if (!DIST) return null;
  const p = join(DIST, name.split('?')[0]);
  if (!existsSync(p) || statSync(p).isDirectory()) return null;
  if (!gz.has(p)) gz.set(p, gzipSync(readFileSync(p), { level: 9 }).length);
  return gz.get(p);
}

// ---------- per target, per engine ----------

// 'ours-annexb' only appears in results from before Annex B became the engine's one encoder path.
const ENGINES = ['ours', 'remotion', 'ours-annexb'];
const peak = (xs) => (xs.length ? Math.max(...xs) : null);

function engineSummary(t, engine) {
  const ms = t.messages.filter((m) => m.engine === engine);
  if (!ms.length) return null;
  const result = (test) => ms.find((m) => m.id === 'result' && m.test === test) ?? null;
  const done = ms.find((m) => m.id === 'engine-done');
  const from = Math.min(...ms.map((m) => m.t));
  const to = Math.max(...ms.map((m) => m.t));
  const exportPhase = ms.filter((m) => m.id === 'phase' && m.phase === 'export').map((m) => m.t);
  const during = (a, b) => t.memory.filter((s) => s.rssMB != null && s.t >= a && s.t <= b).map((s) => s.rssMB);
  const exp = result('export');
  const pre = result('preview');
  const st = result('startup');
  const downloads = done?.downloads ?? null;
  const own = downloads?.filter((d) => !/^https?:/.test(d.name)) ?? [];
  const other = downloads?.filter((d) => /^https?:/.test(d.name)) ?? [];
  return {
    finished: !!done,
    load: result('load'),
    startup: st && { ok: st.ok, reason: st.reason ?? null, ms: st.ms },
    export: exp && {
      ok: exp.ok,
      error: exp.error ?? null,
      seconds: exp.ms ? +(exp.ms / 1000).toFixed(2) : null,
      realtime: exp.realtime ?? null,
      MB: exp.bytes ? +(exp.bytes / 1e6).toFixed(2) : null,
      file: exp.file ?? null,
      encoder: exp.detail?.config?.hardwareAcceleration ?? null,
      drawMs: exp.detail?.drawMs ?? null,
      encodeMs: exp.detail?.encodeMs ?? null,
      textOverflows: exp.detail?.textOverflows ?? null,
      checks: exp.detail?.checks ?? null,
    },
    fonts: result('fonts') && {
      ok: result('fonts').ok,
      error: result('fonts').error ?? null,
      worstFile: result('fonts').worstFile ?? null,
      worstLine: result('fonts').worstLine ?? null,
      failures: result('fonts').failures ?? [],
    },
    shellChecks: result('checks') && {
      ok: result('checks').ok,
      problems: result('checks').problems ?? [],
      examples: result('checks').examples ?? [],
    },
    playback: result('playback') && {
      ok: result('playback').ok,
      error: result('playback').error ?? null,
      duration: result('playback').duration ?? null,
    },
    stills: result('stills') && {
      ok: result('stills').ok,
      ms: result('stills').ms,
      error: result('stills').error ?? null,
    },
    preview: pre && {
      ok: pre.ok,
      error: pre.error ?? null,
      fps: pre.fps ?? null,
      screen: pre.screen ?? null,
      detail: pre.detail ?? null,
    },
    downloads: downloads && {
      files: downloads.length,
      ownBytes: own.reduce((a, d) => a + d.bytes, 0),
      ownGzip: DIST ? own.reduce((a, d) => a + (gzBytes(d.name) ?? d.bytes), 0) : null,
      otherBytes: other.reduce((a, d) => a + d.bytes, 0),
      otherFiles: other.length,
    },
    memory: {
      peakRssMB: peak(during(from, to)),
      exportPeakRssMB: exportPhase.length === 2 ? peak(during(exportPhase[0], exportPhase[1])) : null,
      peakHeapMB: peak(ms.map((m) => m.heapMB).filter((v) => v != null)),
      peakAppPssMB: peak(ms.map((m) => m.appPssMB).filter((v) => v != null)),
    },
  };
}

// ---------- look ----------

function compare(aPath, bPath, sidePath) {
  try {
    const a = decodePng(readFileSync(aPath));
    const b = decodePng(readFileSync(bPath));
    if (a.width !== b.width || a.height !== b.height)
      return { error: `sizes differ: ${a.width}×${a.height} and ${b.width}×${b.height}` };
    const d = difference(a, b);
    const c = clusters(a, b);
    if (sidePath) writeFileSync(sidePath, encodePng(sideBySide(a, b)));
    return { ...d, largest: c.largest, fails: c.largest >= CLUSTER || c.blocks >= AREAS };
  } catch (e) {
    return { error: String(e.message ?? e) };
  }
}
const worst = (ds) => {
  const ok = ds.filter((d) => d && !d.error);
  if (!ok.length) return ds.length ? { error: ds[0].error } : null;
  return {
    frames: ok.length,
    pixels: +(Math.max(...ok.map((d) => d.pixels)) * 100).toFixed(2),
    areas: +(Math.max(...ok.map((d) => d.areas)) * 100).toFixed(2),
    mean: Math.max(...ok.map((d) => d.mean)),
    largest: Math.max(...ok.map((d) => d.largest ?? 0)),
    failed: ok.filter((d) => d.fails).length,
  };
};

const storyOf = (label) => (label.includes('~') ? label.slice(label.indexOf('~')) : '');
const refFor = (t) => (REF ? (targets.get(REF + storyOf(t.label)) ?? null) : null);
const ref = REF ? (targets.get(REF) ?? [...targets.values()].find((t) => t.label.startsWith(`${REF}~`)) ?? null) : null;
const summary = [];
for (const t of [...targets.values()].sort((a, b) => a.label.localeCompare(b.label))) {
  const ref = refFor(t);
  const side = join(OUT, 'look', safe(t.label));
  mkdirSync(side, { recursive: true });
  const stills = Object.keys(t.frames)
    .filter((k) => k.startsWith('remotion-still-'))
    .map((k) => k.replace('remotion-', ''));
  const row = {
    label: t.label,
    device: t.device,
    shell: t.shell,
    done: t.messages.some((m) => m.id === 'done'),
    encoders: t.messages.find((m) => m.test === 'encoders')?.encoders ?? null,
    pageErrors: t.messages
      .filter((m) => m.id === 'page-error')
      .map((m) => m.message)
      .slice(0, 5),
    engines: Object.fromEntries(ENGINES.map((e) => [e, engineSummary(t, e)])),
    look: {
      // Today's look against the port, on this same browser.
      remotionVsOurs: worst(
        stills
          .filter((k) => t.frames[`ours-${k}`])
          .map((k) =>
            compare(t.frames[`remotion-${k}`], t.frames[`ours-${k}`], join(side, `remotion-vs-ours-${k}.png`)),
          ),
      ),
      // The same engine on this browser against the reference browser: how far the look drifts between them.
      vsRef:
        ref && ref !== t
          ? Object.fromEntries(
              ENGINES.map((e) => [
                e,
                worst(
                  Object.keys(t.frames)
                    .filter((k) => k.startsWith(`${e}-still-`) && ref.frames[k])
                    .map((k) => compare(ref.frames[k], t.frames[k], join(side, `ref-vs-here-${k}.png`))),
                ),
              ]),
            )
          : null,
    },
  };
  summary.push(row);
}
writeFileSync(join(OUT, 'summary.json'), JSON.stringify({ ref: ref?.label ?? null, targets: summary }, null, 1));

// ---------- markdown ----------

const yes = (v) => (v == null ? '–' : v ? 'yes' : 'NO');
const mb = (b) => (b == null ? '–' : (b / 1e6).toFixed(2));
// Only Remotion vs ours is held to compare.mjs's tolerance; across browsers the cluster is shown for reference.
const lookCell = (l, judged = false) =>
  !l
    ? '–'
    : l.error
      ? `error: ${l.error}`
      : `${l.pixels}% (${l.areas}% areas, cluster ${l.largest})${judged && l.failed ? ` **${l.failed} of ${l.frames} frames moved or lost something**` : ''}`;
let md = `| target | engine | startup check | export | speed | file | plays | preview | late frames | download (gzip) | peak memory | look vs ${ref?.label ?? 'ref'} |\n|---|---|---|---|---|---|---|---|---|---|---|---|\n`;
for (const r of summary) {
  for (const e of ENGINES) {
    const s = r.engines[e];
    if (!s) {
      if (e !== 'ours-annexb') md += `| ${r.label} | ${e} | did not run | | | | | | | | | |\n`;
      continue;
    }
    const x = s.export;
    // On a phone only the page's own heap can be read; the app's number leaves out the web view's processes.
    const mem = r.shell?.kind === 'android-webview' ? s.memory.peakHeapMB : (s.memory.peakRssMB ?? s.memory.peakHeapMB);
    md += `| ${r.label} | ${e} | ${s.startup ? (s.startup.ok ? `ok ${s.startup.ms} ms` : `NO: ${s.startup.reason}`) : '–'} | ${x ? (x.ok ? 'ok' : `NO: ${x.error ?? JSON.stringify(x.file)}`) : s.finished ? '–' : 'did not finish'} | ${x?.realtime ? `${x.seconds} s (${x.realtime}×)` : '–'} | ${x?.MB ? `${x.MB} MB ${x.file?.codec ?? ''}` : '–'} | ${yes(s.playback?.ok)} | ${s.preview ? (s.preview.ok ? `${s.preview.fps} fps` : `NO: ${s.preview.error}`) : '–'} | ${s.preview?.screen ? `${s.preview.screen.late} of ${s.preview.screen.frames}, worst ${s.preview.screen.worstMs} ms` : '–'} | ${s.downloads ? `${mb(s.downloads.ownBytes)} MB (${mb(s.downloads.ownGzip)})${s.downloads.otherFiles ? ` + ${s.downloads.otherFiles} from other sites` : ''}` : '–'} | ${mem ?? '–'} MB | ${lookCell(r.look.vsRef?.[e])} |\n`;
  }
  const sc = r.engines.ours?.shellChecks;
  md += `| ${r.label} | Remotion vs ours | ${sc ? (sc.ok ? 'shell checks ok' : `shell checks: ${sc.problems.join('; ')}`) : ''} | | | | | | | | | ${lookCell(r.look.remotionVsOurs, true)} |\n`;
  // Every face file and fallback run (Greek, Latin Extended) against the browser's widths, within BOX_MARGIN.
  const fo = r.engines.ours?.fonts;
  const pct = (v) => (v == null ? '–' : `${(v * 100).toFixed(2)}%`);
  if (fo)
    md += `| ${r.label} | fonts | ${fo.ok ? `ok, worst file ${pct(fo.worstFile?.widthError)}, worst line ${pct(fo.worstLine?.widthError)}` : `NO: ${fo.error ?? fo.failures.join('; ')}`} | | | | | | | | | |\n`;
}
md += '\n';
md += '| target | H.264 Baseline | Main | High |\n|---|---|---|---|\n';
const enc = (r, name) => {
  const e = r.encoders?.find((x) => x.name === name);
  return !e
    ? '–'
    : e.works
      ? 'works'
      : !e.supported
        ? 'not offered'
        : e.error
          ? `error: ${e.error}`
          : `offered, ${e.packets ?? 0} of 30 frames came out`;
};
for (const r of summary) md += `| ${r.label} | ${enc(r, 'baseline')} | ${enc(r, 'main')} | ${enc(r, 'high')} |\n`;
md += '\n';
for (const r of summary)
  md += `- **${r.label}**: ${r.shell ? `${r.shell.kind ?? r.shell} ${r.shell.model ?? ''} ${r.shell.soc ?? ''} Android ${r.shell.android ?? ''} ${r.shell.webview ?? ''} · ` : ''}${r.device?.userAgent ?? 'no device report'}${r.done ? '' : ' · **did not finish**'}\n`;
writeFileSync(join(OUT, 'summary.md'), md);
console.log(md);
