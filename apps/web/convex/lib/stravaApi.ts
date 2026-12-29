// Strava's API, trimmed to the shapes in @endou/core/strava/types so the browser only gets what the picker
// and story need. Nothing here is stored: activity lists and streams go straight back to the athlete's browser.

import type { ProgressActivity, StravaActivity, StravaLap, StravaStreams } from '@endou/core/strava/types';

const API = 'https://www.strava.com/api/v3';
export const PER_PAGE = 30;
/** The most Strava gives at once, so three months are normally one read, and one more to see that it was all. */
export const PROGRESS_PER_PAGE = 200;

/**
 * activity:read, not read_all: Strava then leaves out privacy-zone points and "Only You"
 * activities, so a video someone shares can never reveal a hidden start or finish.
 */
export const SCOPE = 'read,activity:read';

export type TokenResponse = {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  athlete?: { id: number; firstname?: string; lastname?: string; profile_medium?: string };
};

export class StravaError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

function config() {
  const clientId = process.env.STRAVA_CLIENT_ID;
  const clientSecret = process.env.STRAVA_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw new Error('Strava is not configured (STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET).');
  return { clientId, clientSecret };
}

export function authorizeUrl(state: string, redirectUri: string): string {
  const url = new URL('https://www.strava.com/oauth/authorize');
  url.search = new URLSearchParams({
    client_id: config().clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    approval_prompt: 'auto',
    scope: SCOPE,
    state,
  }).toString();
  return url.toString();
}

export async function tokenRequest(params: Record<string, string>): Promise<TokenResponse | null> {
  const { clientId, clientSecret } = config();
  const res = await fetch('https://www.strava.com/oauth/token', {
    method: 'POST',
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, ...params }),
  });
  return res.ok ? ((await res.json()) as TokenResponse) : null;
}

/** Revoking the refresh token also revokes its access tokens, and works after the access token expired. */
export async function revoke(refreshToken: string): Promise<void> {
  const { clientId, clientSecret } = config();
  await fetch('https://www.strava.com/oauth/revoke', {
    method: 'POST',
    headers: { authorization: `Basic ${btoa(`${clientId}:${clientSecret}`)}` },
    body: new URLSearchParams({ token: refreshToken, token_type_hint: 'refresh_token' }),
  }).catch(() => {});
}

async function get(path: string, token: string): Promise<unknown> {
  const res = await fetch(`${API}${path}`, { headers: { authorization: `Bearer ${token}` } });
  if (res.ok) return res.json();
  if (res.status === 401) throw new StravaError('Strava access was revoked. Connect again.', 401);
  if (res.status === 404) throw new StravaError('Strava activity not found.', 404);
  if (res.status === 429) throw new StravaError('Strava rate limit reached. Try again in 15 minutes.', 429);
  throw new StravaError(`Strava returned ${res.status}.`, 502);
}

type RawActivity = {
  id: number;
  name: string;
  sport_type?: string;
  type?: string;
  start_date: string;
  start_date_local?: string;
  elapsed_time: number;
  moving_time?: number;
  distance: number;
  start_latlng?: number[];
  end_latlng?: number[];
  map?: { summary_polyline?: string | null };
  average_heartrate?: number;
  manual?: boolean;
  trainer?: boolean;
  device_name?: string;
};

type RawLap = {
  start_date: string;
  elapsed_time: number;
  distance: number;
  average_speed?: number;
  average_heartrate?: number;
  average_watts?: number;
  device_watts?: boolean;
  average_cadence?: number;
};

const latLng = (v: number[] | undefined): [number, number] | null =>
  Array.isArray(v) && v.length === 2 ? [v[0], v[1]] : null;

export async function listActivities(
  token: string,
  page: number,
): Promise<{ activities: StravaActivity[]; hasMore: boolean }> {
  const raw = (await get(`/athlete/activities?page=${page}&per_page=${PER_PAGE}`, token)) as RawActivity[];
  const activities = raw
    // Manual entries have no recorded streams, so they cannot be drawn.
    .filter((a) => !a.manual)
    .map((a) => ({
      id: a.id,
      name: a.name,
      sportType: a.sport_type ?? a.type ?? 'Workout',
      start: a.start_date,
      elapsed: a.elapsed_time,
      moving: a.moving_time ?? a.elapsed_time,
      distance: a.distance,
      startLatLng: latLng(a.start_latlng),
      endLatLng: latLng(a.end_latlng),
      // start_latlng is blank when the start is in a privacy zone; the route is trimmed instead.
      hasGps: !!a.map?.summary_polyline,
      avgHr: a.average_heartrate ?? null,
      trainer: a.trainer ?? false,
      device: a.device_name ?? null,
    }));
  return { activities, hasMore: raw.length === PER_PAGE };
}

/**
 * The activities between two days (both included, "YYYY-MM-DD"), trimmed to what the Progress image draws. Strava
 * filters by UTC time, so this asks for every time zone's version of those days and the browser keeps the athlete's own.
 */
export async function progressActivities(
  token: string,
  { from, to, page }: { from: string; to: string; page: number },
): Promise<{ activities: ProgressActivity[]; hasMore: boolean }> {
  const after = Date.parse(`${from}T00:00:00Z`) / 1000 - 14 * 3600;
  const before = Date.parse(`${to}T00:00:00Z`) / 1000 + (24 + 12) * 3600;
  const raw = (await get(
    `/athlete/activities?after=${after}&before=${before}&page=${page}&per_page=${PROGRESS_PER_PAGE}`,
    token,
  )) as RawActivity[];
  const activities = raw
    .filter((a) => !a.manual)
    .map((a) => ({
      id: a.id,
      sportType: a.sport_type ?? a.type ?? 'Workout',
      // Strava ends it with a Z, though it is not UTC.
      startLocal: (a.start_date_local ?? a.start_date).replace(/Z$/, ''),
      distance: a.distance,
      trainer: a.trainer ?? false,
      device: a.device_name ?? null,
      route: a.map?.summary_polyline || null,
    }));
  // Strava may send a short page before the last one, so only an empty page means the end.
  return { activities, hasMore: raw.length > 0 };
}

export async function activityStreams(token: string, id: number): Promise<StravaStreams> {
  const [s, rawLaps] = (await Promise.all([
    get(
      `/activities/${id}/streams?keys=time,latlng,distance,heartrate,velocity_smooth,watts,altitude&key_by_type=true`,
      token,
    ),
    get(`/activities/${id}/laps`, token),
  ])) as [Partial<Record<string, { data: unknown[] }>>, RawLap[]];
  const laps: StravaLap[] = rawLaps.map((l) => ({
    start: l.start_date,
    elapsed: l.elapsed_time,
    distance: l.distance,
    avgSpeed: l.average_speed ?? (l.elapsed_time > 0 ? l.distance / l.elapsed_time : 0),
    avgHr: l.average_heartrate ?? null,
    // Without a power meter Strava fills in an estimate, which would make up the indoor graph.
    avgWatts: l.device_watts && l.average_watts ? l.average_watts : null,
    avgCadence: l.average_cadence ?? null,
  }));
  return {
    time: (s.time?.data as number[] | undefined) ?? [],
    latlng: (s.latlng?.data as [number, number][] | undefined) ?? null,
    distance: (s.distance?.data as number[] | undefined) ?? null,
    heartrate: (s.heartrate?.data as number[] | undefined) ?? null,
    velocity: (s.velocity_smooth?.data as number[] | undefined) ?? null,
    watts: (s.watts?.data as (number | null)[] | undefined) ?? null,
    altitude: (s.altitude?.data as number[] | undefined) ?? null,
    laps,
  };
}

/** Where Strava keeps activity photos. A URL anywhere else is not downloaded. */
const PHOTO_HOSTS = /\.(cloudfront\.net|strava\.com)$/;
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
/** A Convex value holds 1 MiB at most; the 600 px photo is a fraction of that. */
const PHOTO_MAX_BYTES = 900_000;

export type CoverPhoto = { bytes: ArrayBuffer; type: string };

function photoUrl(address: string): string | null {
  if (!URL.canParse(address)) return null;
  const url = new URL(address);
  const ok = url.protocol === 'https:' && !url.username && !url.password && !url.port && PHOTO_HOSTS.test(url.hostname);
  return ok ? url.href : null;
}

/**
 * The activity's cover photo (`photos.primary`, about 600 px), or null when it has none. Its bytes are passed
 * on to the athlete's browser, which can only draw a picture into a video when it may read it, and are not kept.
 * The address only ever comes from Strava's own answer about the athlete's activity.
 */
export async function activityCover(token: string, id: number): Promise<CoverPhoto | null> {
  const activity = (await get(`/activities/${id}`, token)) as {
    photos?: { primary?: { urls?: Record<string, string> } | null };
  };
  const address = activity.photos?.primary?.urls?.['600'];
  const url = address ? photoUrl(address) : null;
  if (!url) return null;
  // No token here. Convex's runtime may follow redirects whatever the request asks, so the answer has to come
  // from a photo host too.
  const res = await fetch(url);
  const type = res.headers.get('content-type')?.split(';')[0].trim().toLowerCase() ?? '';
  const from = res.url ? photoUrl(res.url) : url;
  const ok =
    res.ok && !!from && PHOTO_TYPES.includes(type) && Number(res.headers.get('content-length') ?? 0) <= PHOTO_MAX_BYTES;
  const bytes = ok ? await readCapped(res, PHOTO_MAX_BYTES) : (await res.body?.cancel(), null);
  // Not 401 whatever the photo host answers: that would read as the athlete revoking access.
  if (!bytes) throw new StravaError('Could not get the photo from Strava.', 502);
  return { bytes, type };
}

/** The body, or null as soon as it passes `max` bytes, without reading the rest: a length header can be missing. */
async function readCapped(res: Response, max: number): Promise<ArrayBuffer | null> {
  if (!res.body) return new ArrayBuffer(0);
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.byteLength;
  }
  return out.buffer;
}

export const athleteName = (t: TokenResponse) =>
  [t.athlete?.firstname, t.athlete?.lastname].filter(Boolean).join(' ') || 'Strava athlete';
