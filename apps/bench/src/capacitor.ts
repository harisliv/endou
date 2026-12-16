// The bench inside the real Capacitor app (apps/mobile built with ENDOU_WEB_DIR=../bench/dist).
//
// Capacitor opens index.html with no query, so CI writes the bench's query into run.json next to it
// (lab/matrix/ci/capacitor-*.sh). Reports then go out through Capacitor's own plugins:
//   server=<url>   POST <url>/report through native HTTP (the simulator / emulator job's server.mjs)
//   file=1         append to device-results.jsonl in the app's external files (Firebase Test Lab pulls it)
//   exit=1         close the app when done (Test Lab's game loop waits for that)

import { App } from '@capacitor/app';
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';

export const inCapacitor = Capacitor.isNativePlatform();

/** Loads run.json's query into the URL once; returns true when the page is about to reload with it. */
export async function loadRunQuery(): Promise<boolean> {
  if (!inCapacitor || location.search) return false;
  try {
    const res = await fetch('run.json', { cache: 'no-store' });
    if (!res.ok) return false;
    const { query } = (await res.json()) as { query: string };
    // One APK serves every emulator and phone, so the label can name the device: {model}, {android} (version).
    const ua = /Android ([\d.]+); ([^;)]+)/.exec(navigator.userAgent);
    const q = query
      .replace(
        '{model}',
        (ua?.[2] ?? 'unknown')
          .trim()
          .replace(/[^A-Za-z0-9]+/g, '-')
          .toLowerCase(),
      )
      .replace('{android}', ua?.[1] ?? 'unknown');
    location.replace(`${location.pathname}?${q}`);
    return true;
  } catch {
    return false;
  }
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

export async function capacitorDone(params: URLSearchParams) {
  if (params.get('exit') === '1') await App.exitApp();
}
