// Strava OAuth and a thin read-only proxy, written against Web Request/Response
// so the same handler runs as a Vercel Function and as Vite dev middleware.
//
//   GET  /api/strava/me          connection status
//   GET  /api/strava/login       redirect to Strava's consent screen
//   GET  /api/strava/callback    code -> tokens, stored in a sealed cookie
//   GET  /api/strava/activities  recent activities, ?page=1
//   GET  /api/strava/streams     GPS/time/HR/power streams and laps, ?id=123
//   POST /api/strava/logout      revoke the tokens and forget them
//   GET  /api/strava/webhook     Strava's subscription check (hub.challenge echo)
//   POST /api/strava/webhook     Strava's push events (deauthorize, activity create/update/delete)

import type { StravaActivity, StravaLap, StravaMe, StravaStreams } from '../src/strava/types';
import { cookie, readCookie, seal, unseal } from './session.js';

export type StravaEnv = {
  STRAVA_CLIENT_ID?: string;
  STRAVA_CLIENT_SECRET?: string;
  /** Any long random string; encrypts the session cookie. */
  SESSION_SECRET?: string;
  /** Any random string; Strava echoes it back when the webhook subscription is created. */
  STRAVA_WEBHOOK_VERIFY_TOKEN?: string;
};

type Config = { clientId: string; clientSecret: string; secret: string };

type Session = { access: string; refresh: string; expiresAt: number; name: string };

type TokenResponse = {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  athlete?: { firstname?: string; lastname?: string };
};

const SESSION = 'strava_session';
const STATE = 'strava_state';
const SESSION_MAX_AGE = 90 * 24 * 3600;
const PER_PAGE = 30;
const API = 'https://www.strava.com/api/v3';

export async function handleStrava(request: Request, env: StravaEnv): Promise<Response> {
  const url = new URL(request.url);
  const action = url.pathname.replace(/^\/api\/strava\/?/, '').replace(/\/$/, '');
  const config = readConfig(env);

  if (request.method === 'GET' && action === 'me') return me(request, config);
  if (action === 'webhook') return webhook(request, url, env);
  if (!config) return json({ error: 'Strava is not configured on this server.' }, 503);

  if (request.method === 'GET') {
    if (action === 'login') return login(request, config);
    if (action === 'callback') return callback(request, config);
    if (action === 'activities') return withSession(request, config, (token) => activities(url, token));
    if (action === 'streams') return withSession(request, config, (token) => streams(url, token));
  }
  if (request.method === 'POST' && action === 'logout') return logout(request, config);
  return json({ error: 'Not found' }, 404);
}

function readConfig(env: StravaEnv): Config | null {
  const { STRAVA_CLIENT_ID: clientId, STRAVA_CLIENT_SECRET: clientSecret, SESSION_SECRET: secret } = env;
  return clientId && clientSecret && secret ? { clientId, clientSecret, secret } : null;
}

async function me(request: Request, config: Config | null): Promise<Response> {
  if (!config) return json({ configured: false } satisfies StravaMe);
  const session = await unseal<Session>(readCookie(request, SESSION), config.secret);
  return json((session ? { configured: true, connected: true, name: session.name } : { configured: true, connected: false }) satisfies StravaMe);
}

function login(request: Request, config: Config): Response {
  const state = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64url');
  const authorize = new URL('https://www.strava.com/oauth/authorize');
  authorize.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: `${new URL(request.url).origin}/api/strava/callback`,
    response_type: 'code',
    approval_prompt: 'auto',
    // activity:read, not read_all: Strava then leaves out privacy-zone points and "Only You"
    // activities, so a video someone shares can never reveal a hidden start or finish.
    scope: 'read,activity:read',
    state,
  }).toString();
  return redirect(authorize.toString(), [cookie(request, STATE, state, 600)]);
}

async function callback(request: Request, config: Config): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const clearState = cookie(request, STATE, '', 0);
  const state = params.get('state');
  if (params.get('error')) return redirect('/?strava=denied', [clearState]);
  if (!state || state !== readCookie(request, STATE)) return redirect('/?strava=error', [clearState]);

  // The consent screen lets people untick scopes; without activity access there is nothing to show.
  const scopes = (params.get('scope') ?? '').split(',');
  if (!scopes.includes('activity:read_all') && !scopes.includes('activity:read')) return redirect('/?strava=scope', [clearState]);

  const tokens = await tokenRequest(config, { grant_type: 'authorization_code', code: params.get('code') ?? '' });
  if (!tokens) return redirect('/?strava=error', [clearState]);

  const name = [tokens.athlete?.firstname, tokens.athlete?.lastname].filter(Boolean).join(' ') || 'Strava athlete';
  const session: Session = { access: tokens.access_token, refresh: tokens.refresh_token, expiresAt: tokens.expires_at, name };
  return redirect('/?strava=connected', [clearState, cookie(request, SESSION, await seal(session, config.secret), SESSION_MAX_AGE)]);
}

async function logout(request: Request, config: Config): Promise<Response> {
  const session = await unseal<Session>(readCookie(request, SESSION), config.secret);
  if (session) {
    // Revoking the refresh token also revokes its access tokens, and works after the access token expired.
    await fetch('https://www.strava.com/oauth/revoke', {
      method: 'POST',
      headers: { authorization: `Basic ${Buffer.from(`${config.clientId}:${config.clientSecret}`).toString('base64')}` },
      body: new URLSearchParams({ token: session.refresh, token_type_hint: 'refresh_token' }),
    }).catch(() => {});
  }
  return new Response(null, { status: 204, headers: { 'set-cookie': cookie(request, SESSION, '', 0) } });
}

type WebhookEvent = {
  object_type: 'activity' | 'athlete';
  object_id: number;
  aspect_type: 'create' | 'update' | 'delete';
  owner_id: number;
  updates?: Record<string, string>;
};

/**
 * Strava pushes deauthorizations and activity deletions here. Nothing about an athlete is
 * stored server-side (tokens live in their own cookie, streams are never kept), so there is
 * nothing to purge yet; once a database holds anything keyed by athlete, delete it here
 * (Policy 6.3: within 48 h of an activity deletion; 7.4: within 30 days of a revocation).
 * Strava expects a 200 within two seconds, so keep any work here short or queue it.
 */
async function webhook(request: Request, url: URL, env: StravaEnv): Promise<Response> {
  const verifyToken = env.STRAVA_WEBHOOK_VERIFY_TOKEN;
  if (!verifyToken) return json({ error: 'Webhook is not configured on this server.' }, 503);

  if (request.method === 'GET') {
    const p = url.searchParams;
    if (p.get('hub.mode') !== 'subscribe' || p.get('hub.verify_token') !== verifyToken) return json({ error: 'Forbidden' }, 403);
    return json({ 'hub.challenge': p.get('hub.challenge') ?? '' });
  }
  if (request.method === 'POST') {
    const event = (await request.json().catch(() => null)) as WebhookEvent | null;
    if (!event) return json({ error: 'Bad event.' }, 400);
    return json({ ok: true });
  }
  return json({ error: 'Not found' }, 404);
}

/** Runs `fn` with a valid access token, refreshing it (and the cookie) when it is about to expire. */
async function withSession(request: Request, config: Config, fn: (token: string) => Promise<Response>): Promise<Response> {
  let session = await unseal<Session>(readCookie(request, SESSION), config.secret);
  if (!session) return json({ error: 'Not connected to Strava.' }, 401);

  let refreshed: string | null = null;
  if (session.expiresAt - 120 < Date.now() / 1000) {
    const tokens = await tokenRequest(config, { grant_type: 'refresh_token', refresh_token: session.refresh });
    if (!tokens) return json({ error: 'Strava connection expired. Connect again.' }, 401, [cookie(request, SESSION, '', 0)]);
    session = { ...session, access: tokens.access_token, refresh: tokens.refresh_token, expiresAt: tokens.expires_at };
    refreshed = cookie(request, SESSION, await seal(session, config.secret), SESSION_MAX_AGE);
  }

  const res = await fn(session.access);
  if (res.status === 401) res.headers.append('set-cookie', cookie(request, SESSION, '', 0));
  else if (refreshed) res.headers.append('set-cookie', refreshed);
  return res;
}

async function tokenRequest(config: Config, params: Record<string, string>): Promise<TokenResponse | null> {
  const res = await fetch('https://www.strava.com/oauth/token', {
    method: 'POST',
    body: new URLSearchParams({ client_id: config.clientId, client_secret: config.clientSecret, ...params }),
  });
  return res.ok ? ((await res.json()) as TokenResponse) : null;
}

async function stravaGet(path: string, token: string): Promise<{ data: unknown } | { error: Response }> {
  const res = await fetch(`${API}${path}`, { headers: { authorization: `Bearer ${token}` } });
  if (res.ok) return { data: await res.json() };
  if (res.status === 401) return { error: json({ error: 'Strava access was revoked. Connect again.' }, 401) };
  if (res.status === 404) return { error: json({ error: 'Strava activity not found.' }, 404) };
  if (res.status === 429) return { error: json({ error: 'Strava rate limit reached. Try again in 15 minutes.' }, 429) };
  return { error: json({ error: `Strava returned ${res.status}.` }, 502) };
}

type RawActivity = {
  id: number;
  name: string;
  sport_type?: string;
  type?: string;
  start_date: string;
  elapsed_time: number;
  distance: number;
  start_latlng?: number[];
  end_latlng?: number[];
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

const latLng = (v: number[] | undefined): [number, number] | null => (Array.isArray(v) && v.length === 2 ? [v[0], v[1]] : null);

async function activities(url: URL, token: string): Promise<Response> {
  const page = Math.min(50, Math.max(1, Number.parseInt(url.searchParams.get('page') ?? '1', 10) || 1));
  const got = await stravaGet(`/athlete/activities?page=${page}&per_page=${PER_PAGE}`, token);
  if ('error' in got) return got.error;
  const raw = got.data as RawActivity[];
  const list: StravaActivity[] = raw
    // Manual entries have no recorded streams, so they cannot be drawn.
    .filter((a) => !a.manual)
    .map((a) => ({
      id: a.id,
      name: a.name,
      sportType: a.sport_type ?? a.type ?? 'Workout',
      start: a.start_date,
      elapsed: a.elapsed_time,
      distance: a.distance,
      startLatLng: latLng(a.start_latlng),
      endLatLng: latLng(a.end_latlng),
      avgHr: a.average_heartrate ?? null,
      trainer: a.trainer ?? false,
      device: a.device_name ?? null,
    }));
  return json({ activities: list, hasMore: raw.length === PER_PAGE });
}

async function streams(url: URL, token: string): Promise<Response> {
  const id = url.searchParams.get('id') ?? '';
  if (!/^\d+$/.test(id)) return json({ error: 'Bad activity id.' }, 400);
  const [got, gotLaps] = await Promise.all([
    stravaGet(`/activities/${id}/streams?keys=time,latlng,distance,heartrate,velocity_smooth,watts,altitude&key_by_type=true`, token),
    stravaGet(`/activities/${id}/laps`, token),
  ]);
  if ('error' in got) return got.error;
  if ('error' in gotLaps) return gotLaps.error;
  const s = got.data as Partial<Record<string, { data: unknown[] }>>;
  const laps: StravaLap[] = (gotLaps.data as RawLap[]).map((l) => ({
    start: l.start_date,
    elapsed: l.elapsed_time,
    distance: l.distance,
    avgSpeed: l.average_speed ?? (l.elapsed_time > 0 ? l.distance / l.elapsed_time : 0),
    avgHr: l.average_heartrate ?? null,
    // Without a power meter Strava fills in an estimate, which would make up the indoor graph.
    avgWatts: l.device_watts && l.average_watts ? l.average_watts : null,
    avgCadence: l.average_cadence ?? null,
  }));
  const body: StravaStreams = {
    time: (s.time?.data as number[] | undefined) ?? [],
    latlng: (s.latlng?.data as [number, number][] | undefined) ?? null,
    distance: (s.distance?.data as number[] | undefined) ?? null,
    heartrate: (s.heartrate?.data as number[] | undefined) ?? null,
    velocity: (s.velocity_smooth?.data as number[] | undefined) ?? null,
    watts: (s.watts?.data as (number | null)[] | undefined) ?? null,
    altitude: (s.altitude?.data as number[] | undefined) ?? null,
    laps,
  };
  return json(body);
}

function json(body: unknown, status = 200, cookies: string[] = []): Response {
  const headers = new Headers({ 'content-type': 'application/json', 'cache-control': 'no-store' });
  for (const c of cookies) headers.append('set-cookie', c);
  return new Response(JSON.stringify(body), { status, headers });
}

function redirect(location: string, cookies: string[]): Response {
  const headers = new Headers({ location, 'cache-control': 'no-store' });
  for (const c of cookies) headers.append('set-cookie', c);
  return new Response(null, { status: 302, headers });
}
