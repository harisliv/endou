// endou as an installed app: what the browser's own bar would otherwise do. Installing it, reloading it, and
// noticing that a newer version is out, since a phone keeps an installed app in memory for days.

import { useEffect, useSyncExternalStore } from 'react';

type InstallPrompt = Event & { prompt: () => Promise<unknown> };

const browser = typeof window !== 'undefined';
/** How long after one look for a new version the next may be. */
const LOOK_AGAIN_MS = 10 * 60_000;

/** An iPad says it is a Mac, but no Mac has a touch screen. */
export const isIOS =
  browser &&
  (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));

/** Opened from the Home Screen, without a browser around it. */
export const isInstalled =
  browser && (matchMedia('(display-mode: standalone)').matches || !!(navigator as { standalone?: boolean }).standalone);

let installPrompt: InstallPrompt | null = null;
let updateReady = false;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

if (browser) {
  // Chrome and Edge hand this over once, early, and only then can the app offer to install itself.
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installPrompt = e as InstallPrompt;
    changed();
  });
  window.addEventListener('appinstalled', () => {
    installPrompt = null;
    changed();
  });
  // A part of the app that a newer deployment has replaced.
  window.addEventListener('vite:preloadError', () => {
    updateReady = true;
    changed();
  });
}

export async function install() {
  const asked = installPrompt;
  // It can be shown only once.
  installPrompt = null;
  await asked?.prompt();
  changed();
}

/** How this browser installs endou: by asking, by hand from the share menu (iOS), or null when it can't or has. */
export function useInstall(): 'ask' | 'by-hand' | null {
  const canAsk = useSyncExternalStore(subscribe, () => !!installPrompt);
  if (isInstalled) return null;
  return canAsk ? 'ask' : isIOS ? 'by-hand' : null;
}

/** Registers the offline page, and turns true once a newer endou is deployed than the one running. */
export function useAppUpdate(): boolean {
  useEffect(() => {
    if (!import.meta.env.PROD) return;
    navigator.serviceWorker?.register('/sw.js', { updateViaCache: 'none' }).catch(() => {});

    let looked = Date.now();
    const look = async () => {
      if (document.visibilityState !== 'visible' || updateReady || Date.now() - looked < LOOK_AGAIN_MS) return;
      looked = Date.now();
      const res = await fetch('/version.txt', { cache: 'no-store' }).catch(() => null);
      if (!res?.ok || (await res.text()) === import.meta.env.VITE_BUILD_ID) return;
      updateReady = true;
      changed();
    };
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, []);
  return useSyncExternalStore(subscribe, () => updateReady);
}
