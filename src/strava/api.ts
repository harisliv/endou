import type { StravaActivity, StravaMe, StravaStreams } from './types';

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(path, { credentials: 'same-origin' });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error ?? `Request failed (${res.status}).`);
  return body as T;
}

export const fetchMe = () => getJson<StravaMe>('/api/strava/me');

export const fetchActivities = (page: number) => getJson<{ activities: StravaActivity[]; hasMore: boolean }>(`/api/strava/activities?page=${page}`);

export const fetchStreams = (id: number) => getJson<StravaStreams>(`/api/strava/streams?id=${id}`);

export const disconnect = () => fetch('/api/strava/logout', { method: 'POST', credentials: 'same-origin' });
