import type { StravaActivity, StravaMe, StravaStreams } from './types';

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(path, { credentials: 'same-origin' });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error ?? `Request failed (${res.status}).`);
  return body as T;
}

/** Development only: ?demo swaps the API for made-up activities (see demo.ts). */
const demo = import.meta.env.DEV && new URLSearchParams(location.search).has('demo') ? import('./demo') : null;

export const fetchMe = () => (demo ? demo.then((d) => d.demoMe()) : getJson<StravaMe>('/api/strava/me'));

export const fetchActivities = (page: number) =>
  demo ? demo.then((d) => d.demoActivities()) : getJson<{ activities: StravaActivity[]; hasMore: boolean }>(`/api/strava/activities?page=${page}`);

export const fetchStreams = (id: number) => (demo ? demo.then((d) => d.demoStreams(id)) : getJson<StravaStreams>(`/api/strava/streams?id=${id}`));

export const disconnect = () => fetch('/api/strava/logout', { method: 'POST', credentials: 'same-origin' });
