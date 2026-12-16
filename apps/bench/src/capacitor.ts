// The bench inside the real Capacitor app (apps/mobile built with ENDOU_WEB_DIR=../bench/dist).
//
// Capacitor opens index.html with no query, so CI writes the bench's query into run.json next to it
// (lab/capacitor/run-json.mjs), with the stories to run one after another, each on a fresh page. Reports then go out through Capacitor's own plugins:
//   server=<url>   POST <url>/report through native HTTP (the simulator / emulator job's server.mjs)
//   file=1         append to device-results.jsonl in the app's external files (Firebase Test Lab pulls it)
//   exit=1         close the app when done (Test Lab's game loop waits for that)

import { App } from '@capacitor/app';
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';

export const inCapacitor = Capacitor.isNativePlatform();

type RunFile = { query: string; stories?: { name: string; query: string }[] };

async function readRunFile(): Promise<RunFile | null> {
  try {
    const res = await fetch('run.json', { cache: 'no-store' });
    return res.ok ? ((await res.json()) as RunFile) : null;
  } catch {
    return null;
  }
}

// One APK serves every emulator and phone, so the label can name the device: {model}, {android} (version).
function deviceQuery(query: string) {
  const ua = /Android ([\d.]+); ([^;)]+)/.exec(navigator.userAgent);
  const model = (ua?.[2] ?? 'unknown')
    .trim()
    .replace(/[^A-Za-z0-9]+/g, '-')
    .toLowerCase();
  return query.replace('{model}', model).replace('{android}', ua?.[1] ?? 'unknown');
}

/**
 * The query for story `i` of the run file: its base query with the story's own on top, labelled
 * <label>~<story> like every other target (lab/matrix/ci/stories.txt). Without stories, the base query.
 */
export function storyQuery(run: RunFile, i: number): string | null {
  const base = new URLSearchParams(deviceQuery(run.query));
  if (!run.stories?.length) return i === 0 ? base.toString() : null;
  const story = run.stories[i];
  if (!story) return null;
  for (const [k, v] of new URLSearchParams(story.query)) base.set(k, v);
  base.set('label', `${base.get('label') ?? 'capacitor'}~${story.name}`);
  base.set('capStory', String(i));
  return base.toString();
}

/** Loads run.json's first query into the URL once; returns true when the page is about to reload with it. */
export async function loadRunQuery(): Promise<boolean> {
  if (!inCapacitor || location.search) return false;
  const run = await readRunFile();
  const q = run && storyQuery(run, 0);
  if (!q) return false;
  location.replace(`${location.pathname}?${q}`);
  return true;
}

export const shell = () => ({ kind: `capacitor-${Capacitor.getPlatform()}`, userAgent: navigator.userAgent });

/** Sends one report; resolves when it has gone, so the bench's queue keeps the order. */
export async function capacitorReport(params: URLSearchParams, body: string) {
  const server = params.get('server');
  if (server)
    await CapacitorHttp.post({
      url: `${server}/report`,
      headers: { 'Content-Type': 'application/json' },
      data: JSON.parse(body),
    }).catch(() => {});
  if (params.get('file') === '1')
    await Filesystem.appendFile({
      path: 'device-results.jsonl',
      directory: Directory.External,
      data: body + '\n',
      encoding: Encoding.UTF8,
    }).catch(() => {});
}

/** After a story: the next story in run.json on a fresh page, or, after the last, close the app if asked. */
export async function capacitorDone(params: URLSearchParams) {
  const run = await readRunFile();
  const next = run && params.has('capStory') ? storyQuery(run, Number(params.get('capStory')) + 1) : null;
  if (next) return location.replace(`${location.pathname}?${next}`);
  if (params.get('exit') === '1') await App.exitApp();
}
