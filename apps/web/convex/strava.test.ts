// The Connect Strava linking rules, the webhook purge and the account actions, against an in-memory
// Convex with Strava's and WorkOS's APIs mocked.

import rateLimiter from '@convex-dev/rate-limiter/test';
import { convexTest } from 'convex-test';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vite-plus/test';
import { api } from './_generated/api';
import schema from './schema';

const modules = import.meta.glob('./**/*.ts');
const REDIRECT = 'http://localhost:3000/auth/strava/callback';

/** Strava athletes the mocked OAuth server hands out, by authorization code. */
const ATHLETES: Record<string, { id: number; firstname: string; lastname: string }> = {
  'code-athlete-1': { id: 1, firstname: 'Ann', lastname: 'Runner' },
  'code-athlete-2': { id: 2, firstname: 'Bo', lastname: 'Rider' },
};

let revoked: string[];
let workosDeleted: string[];
let tokenCounter: number;

function mockApis() {
  revoked = [];
  workosDeleted = [];
  tokenCounter = 0;
  vi.stubGlobal('fetch', async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    // Every request to Strava's OAuth endpoints sends a URLSearchParams body.
    const body = new URLSearchParams(init?.body as URLSearchParams | undefined);
    if (url === 'https://www.strava.com/oauth/token') {
      const n = ++tokenCounter;
      if (body.get('grant_type') === 'refresh_token') {
        if (body.get('refresh_token')?.startsWith('dead')) return new Response('{}', { status: 400 });
        return Response.json({
          access_token: `access-r${n}`,
          refresh_token: `refresh-r${n}`,
          expires_at: now() + 21600,
        });
      }
      const athlete = ATHLETES[body.get('code') ?? ''];
      if (!athlete) return new Response('{}', { status: 400 });
      return Response.json({
        access_token: `access-${n}`,
        refresh_token: `refresh-${n}`,
        expires_at: now() + 21600,
        athlete,
      });
    }
    if (url === 'https://www.strava.com/oauth/revoke') {
      revoked.push(body.get('token') ?? '');
      return new Response('{}');
    }
    if (url.startsWith('https://www.strava.com/api/v3/athlete/activities')) {
      return Response.json([
        {
          id: 11,
          name: 'Run',
          sport_type: 'Run',
          start_date: '2026-10-14T07:00:00Z',
          elapsed_time: 60,
          distance: 200,
          start_latlng: [1, 2],
          end_latlng: [],
          map: { summary_polyline: 'abc' },
          trainer: false,
        },
        {
          id: 12,
          name: 'Manual',
          sport_type: 'Run',
          start_date: '2026-10-14T07:00:00Z',
          elapsed_time: 60,
          distance: 200,
          manual: true,
        },
      ]);
    }
    if (url.startsWith('https://api.workos.com/user_management/users/')) {
      workosDeleted.push(decodeURIComponent(url.split('/').pop()!));
      return new Response(null, { status: 204 });
    }
    throw new Error(`Unexpected fetch ${url}`);
  });
}

const now = () => Math.floor(Date.now() / 1000);

beforeEach(() => {
  vi.stubEnv('STRAVA_CLIENT_ID', '123');
  vi.stubEnv('STRAVA_CLIENT_SECRET', 'secret');
  vi.stubEnv('TOKEN_ENCRYPTION_KEY', 'test-key');
  vi.stubEnv('STRAVA_WEBHOOK_VERIFY_TOKEN', 'verify');
  vi.stubEnv('WORKOS_API_KEY', 'sk_test');
  mockApis();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function setup() {
  const t = convexTest(schema, modules);
  rateLimiter.register(t);
  const as = (name: string) => t.withIdentity({ subject: `user_${name}`, email: `${name}@example.com`, name });
  return { t, as };
}

type Who = ReturnType<ReturnType<typeof setup>['as']>;

async function connect(who: Who, code: string, opts: { replace?: boolean; scope?: string } = {}) {
  await who.mutation(api.users.ensure, {});
  const url = new URL(await who.mutation(api.strava.beginConnect, { redirectUri: REDIRECT, replace: opts.replace }));
  expect(url.searchParams.get('scope')).toBe('read,activity:read');
  expect(url.searchParams.get('redirect_uri')).toBe(REDIRECT);
  const state = url.searchParams.get('state')!;
  return who.action(api.strava.completeConnect, { code, state, scope: opts.scope ?? 'read,activity:read' });
}

const connections = (t: ReturnType<typeof setup>['t']) => t.run((ctx) => ctx.db.query('stravaConnections').collect());
const workouts = (t: ReturnType<typeof setup>['t']) => t.run((ctx) => ctx.db.query('workouts').collect());

describe('linking rules', () => {
  test('an athlete linked to nobody gets connected, with sealed tokens', async () => {
    const { t, as } = setup();
    const ann = as('ann');
    expect(await connect(ann, 'code-athlete-1')).toEqual({ result: 'connected' });
    expect(await ann.query(api.strava.me, {})).toEqual({ connected: true, athleteName: 'Ann Runner', athleteId: 1 });
    const [c] = await connections(t);
    expect(c.accessEnc).not.toContain('access-');
    expect(c.refreshEnc).not.toContain('refresh-');
    expect(c.scope).toBe('read,activity:read');
  });

  test('the same athlete again reconnects with new tokens', async () => {
    const { t, as } = setup();
    const ann = as('ann');
    await connect(ann, 'code-athlete-1');
    const before = (await connections(t))[0];
    expect(await connect(ann, 'code-athlete-1')).toEqual({ result: 'reconnected' });
    const after = await connections(t);
    expect(after).toHaveLength(1);
    expect(after[0].refreshEnc).not.toBe(before.refreshEnc);
  });

  test('an athlete linked to another account is refused, nothing is stored and the grant is revoked', async () => {
    const { t, as } = setup();
    await connect(as('ann'), 'code-athlete-1');
    const bo = as('bo');
    expect(await connect(bo, 'code-athlete-1')).toEqual({ result: 'taken', email: 'a•••@example.com' });
    const all = await connections(t);
    expect(all).toHaveLength(1);
    expect(await bo.query(api.strava.me, {})).toMatchObject({ connected: false });
    expect(revoked).toEqual(['refresh-2']);
  });

  test('a different athlete is refused unless the user confirmed replacing', async () => {
    const { t, as } = setup();
    const ann = as('ann');
    await connect(ann, 'code-athlete-1');
    expect(await connect(ann, 'code-athlete-2')).toEqual({ result: 'different' });
    expect((await connections(t)).map((c) => c.athleteId)).toEqual([1]);
    expect(revoked).toEqual(['refresh-2']);

    expect(await connect(ann, 'code-athlete-2', { replace: true })).toEqual({ result: 'replaced' });
    expect((await connections(t)).map((c) => c.athleteId)).toEqual([2]);
    // The old athlete's grant is withdrawn.
    expect(revoked).toEqual(['refresh-2', 'refresh-1']);
  });

  test("a callback with someone else's state is refused", async () => {
    const { t, as } = setup();
    const ann = as('ann');
    const bo = as('bo');
    await ann.mutation(api.users.ensure, {});
    await bo.mutation(api.users.ensure, {});
    const state = new URL(await ann.mutation(api.strava.beginConnect, { redirectUri: REDIRECT })).searchParams.get(
      'state',
    )!;
    expect(
      await bo.action(api.strava.completeConnect, { code: 'code-athlete-2', state, scope: 'read,activity:read' }),
    ).toEqual({ result: 'error' });
    // Single use: the state is gone for its owner too.
    expect(
      await ann.action(api.strava.completeConnect, { code: 'code-athlete-1', state, scope: 'read,activity:read' }),
    ).toEqual({ result: 'error' });
    expect(await connections(t)).toHaveLength(0);
  });

  test('an expired state is refused', async () => {
    const { t, as } = setup();
    const ann = as('ann');
    await ann.mutation(api.users.ensure, {});
    const state = new URL(await ann.mutation(api.strava.beginConnect, { redirectUri: REDIRECT })).searchParams.get(
      'state',
    )!;
    await t.run(async (ctx) => {
      const row = (await ctx.db.query('oauthStates').first())!;
      await ctx.db.patch(row._id, { expiresAt: Date.now() - 1 });
    });
    expect(
      await ann.action(api.strava.completeConnect, { code: 'code-athlete-1', state, scope: 'read,activity:read' }),
    ).toEqual({ result: 'error' });
  });

  test('unticking activity access on the consent screen is caught', async () => {
    const { t, as } = setup();
    expect(await connect(as('ann'), 'code-athlete-1', { scope: 'read' })).toEqual({ result: 'scope' });
    expect(await connections(t)).toHaveLength(0);
  });

  test('signed-out callers cannot start a connection', async () => {
    const { t } = setup();
    await expect(t.mutation(api.strava.beginConnect, { redirectUri: REDIRECT })).rejects.toThrow('Not signed in');
  });
});

describe('Strava reads', () => {
  test('trim the activity list and drop manual entries', async () => {
    const { as } = setup();
    const ann = as('ann');
    await connect(ann, 'code-athlete-1');
    const res = await ann.action(api.strava.activities, { page: 1 });
    expect(res.hasMore).toBe(false);
    expect(res.activities).toEqual([
      {
        id: 11,
        name: 'Run',
        sportType: 'Run',
        start: '2026-10-14T07:00:00Z',
        elapsed: 60,
        moving: 60,
        distance: 200,
        startLatLng: [1, 2],
        endLatLng: null,
        hasGps: true,
        avgHr: null,
        trainer: false,
        device: null,
      },
    ]);
  });

  test('refresh the token when it is about to expire', async () => {
    const { t, as } = setup();
    const ann = as('ann');
    await connect(ann, 'code-athlete-1');
    await t.run(async (ctx) => {
      const c = (await ctx.db.query('stravaConnections').first())!;
      await ctx.db.patch(c._id, { expiresAt: now() + 60 });
    });
    await ann.action(api.strava.activities, { page: 1 });
    const [c] = await connections(t);
    expect(c.expiresAt).toBeGreaterThan(now() + 3600);
  });

  test('a grant revoked on strava.com removes the connection', async () => {
    const { t, as } = setup();
    const ann = as('ann');
    await connect(ann, 'code-athlete-1');
    await t.run(async (ctx) => {
      const c = (await ctx.db.query('stravaConnections').first())!;
      await ctx.db.patch(c._id, { expiresAt: now() + 60, refreshEnc: c.refreshEnc });
    });
    // Make the refresh fail.
    vi.stubGlobal('fetch', async (input: string | URL) =>
      String(input) === 'https://www.strava.com/oauth/token' ? new Response('{}', { status: 400 }) : new Response('{}'),
    );
    await expect(ann.action(api.strava.activities, { page: 1 })).rejects.toThrow('Connect again');
    expect(await connections(t)).toHaveLength(0);
  });

  test('need a connection', async () => {
    const { as } = setup();
    const ann = as('ann');
    await ann.mutation(api.users.ensure, {});
    await expect(ann.action(api.strava.activities, { page: 1 })).rejects.toThrow('Strava is not connected');
  });
});

describe('progress', () => {
  test("asks for the whole period in every time zone, and keeps the athlete's own date and the route", async () => {
    const { as } = setup();
    const ann = as('ann');
    await connect(ann, 'code-athlete-1');
    const asked: URL[] = [];
    vi.stubGlobal('fetch', async (input: string | URL) => {
      asked.push(new URL(String(input)));
      return Response.json([
        {
          id: 21,
          sport_type: 'Run',
          start_date: '2026-10-31T22:30:00Z',
          start_date_local: '2026-11-01T00:30:00Z',
          elapsed_time: 60,
          distance: 200,
          map: { summary_polyline: 'abc' },
        },
        { id: 22, sport_type: 'Run', start_date: '2026-10-14T07:00:00Z', elapsed_time: 1, distance: 1, manual: true },
      ]);
    });
    const res = await ann.action(api.strava.progress, { from: '2026-10-01', to: '2026-12-31', page: 1 });
    expect(res.hasMore).toBe(true);
    expect(res.activities).toEqual([
      {
        id: 21,
        sportType: 'Run',
        startLocal: '2026-11-01T00:30:00',
        distance: 200,
        trainer: false,
        device: null,
        route: 'abc',
      },
    ]);
    expect(asked).toHaveLength(1);
    const at = (name: string) => new Date(Number(asked[0].searchParams.get(name)) * 1000).toISOString();
    expect([at('after'), at('before')]).toEqual(['2026-09-30T10:00:00.000Z', '2027-01-01T12:00:00.000Z']);
  });

  test('is over only at an empty page, as Strava can send short ones before the last', async () => {
    const { as } = setup();
    const ann = as('ann');
    await connect(ann, 'code-athlete-1');
    vi.stubGlobal('fetch', async () => Response.json([]));
    const res = await ann.action(api.strava.progress, { from: '2026-10-01', to: '2026-12-31', page: 2 });
    expect(res).toEqual({ activities: [], hasMore: false });
  });

  test('refuses more than three months without asking Strava', async () => {
    const { as } = setup();
    const ann = as('ann');
    await connect(ann, 'code-athlete-1');
    for (const [from, to] of [
      ['2026-10-01', '2027-01-01'],
      ['2026-10-02', '2026-10-01'],
      ['2026', '2026-10-01'],
    ])
      await expect(ann.action(api.strava.progress, { from, to, page: 1 })).rejects.toThrow('up to 3 months');
  });
});

describe('cover photo', () => {
  const CDN = 'https://dgtzuqphqg23d.cloudfront.net/abc-600x800.jpg';
  const PIXELS = new Uint8Array([255, 216, 255, 217]);
  let asked: { url: string; init?: RequestInit }[];

  /** Strava names `address` as activity 11's primary photo, and the photo host answers with `answer`. */
  function withPhoto(
    address: string | null,
    answer = () => new Response(PIXELS, { headers: { 'content-type': 'image/jpeg' } }),
  ) {
    asked = [];
    const strava = fetch;
    vi.stubGlobal('fetch', async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === 'https://www.strava.com/api/v3/activities/11') {
        asked.push({ url, init });
        return Response.json({ photos: { primary: address ? { urls: { '100': 'x', '600': address } } : null } });
      }
      if (url === address) {
        asked.push({ url, init });
        return answer();
      }
      return strava(input, init);
    });
  }

  async function connected() {
    const { t, as } = setup();
    await connect(as('ann'), 'code-athlete-1');
    return { t, ann: as('ann') };
  }

  test('passes the 600 px primary photo through, without sending the token to the photo host', async () => {
    const { ann } = await connected();
    withPhoto(CDN);
    const cover = await ann.action(api.strava.coverPhoto, { id: 11 });
    expect(cover?.type).toBe('image/jpeg');
    expect(new Uint8Array(cover!.bytes)).toEqual(PIXELS);
    expect(asked[1].init?.headers).toBeUndefined();
  });

  test('is null for an activity without a photo', async () => {
    const { ann } = await connected();
    withPhoto(null);
    expect(await ann.action(api.strava.coverPhoto, { id: 11 })).toBeNull();
  });

  test('downloads nothing from an address outside the photo hosts', async () => {
    const { ann } = await connected();
    for (const address of [
      'http://dgtzuqphqg23d.cloudfront.net/a.jpg',
      'https://cloudfront.net.example.com/a.jpg',
      'https://user:pw@dgtzuqphqg23d.cloudfront.net/a.jpg',
      'https://169.254.169.254/latest',
      'placeholder',
    ]) {
      withPhoto(address);
      expect(await ann.action(api.strava.coverPhoto, { id: 11 })).toBeNull();
      expect(asked).toHaveLength(1);
    }
  });

  test('refuses what is not a picture, and a photo host saying 401 keeps the connection', async () => {
    const { t, ann } = await connected();
    withPhoto(CDN, () => new Response('<html>', { headers: { 'content-type': 'text/html' } }));
    await expect(ann.action(api.strava.coverPhoto, { id: 11 })).rejects.toThrow('Could not get the photo');
    withPhoto(CDN, () => new Response(null, { status: 401 }));
    await expect(ann.action(api.strava.coverPhoto, { id: 11 })).rejects.toThrow('Could not get the photo');
    expect(await t.run((ctx) => ctx.db.query('stravaConnections').collect())).toHaveLength(1);
  });

  test('refuses a body over the limit with no length header, and an answer from elsewhere after a redirect', async () => {
    const { ann } = await connected();
    // Chunks with no content-length: reading stops once it passes the limit.
    let pulled = 0;
    const endless = () =>
      new Response(
        new ReadableStream({
          pull(c) {
            pulled++;
            c.enqueue(new Uint8Array(100_000));
          },
        }),
        { headers: { 'content-type': 'image/jpeg' } },
      );
    withPhoto(CDN, endless);
    await expect(ann.action(api.strava.coverPhoto, { id: 11 })).rejects.toThrow('Could not get the photo');
    expect(pulled).toBeLessThan(20);
    withPhoto(CDN, () => {
      const res = new Response(PIXELS, { headers: { 'content-type': 'image/jpeg' } });
      Object.defineProperty(res, 'url', { value: 'https://evil.example.com/a.jpg' });
      return res;
    });
    await expect(ann.action(api.strava.coverPhoto, { id: 11 })).rejects.toThrow('Could not get the photo');
  });

  test('needs a signed-in user with a connection', async () => {
    const { t, as } = setup();
    await expect(t.action(api.strava.coverPhoto, { id: 11 })).rejects.toThrow('Not signed in');
    await as('ann').mutation(api.users.ensure, {});
    await expect(as('ann').action(api.strava.coverPhoto, { id: 11 })).rejects.toThrow('Strava is not connected');
  });
});

test('a saved 3D story retains its style alongside older favorites', async () => {
  const { as } = setup();
  const ann = as('ann');
  await ann.mutation(api.users.ensure, {});
  const favorite = {
    id: 'run',
    name: 'Long run',
    kind: { sport: 'run', indoor: false, intervals: false },
    look: {
      view: 'route',
      theme: 'run-afterglow',
      length: 20,
      splitBy: 'distance',
      areaLevel: 'hidden',
      trimMeters: 200,
      showHr: true,
      poolLength: 25,
    },
  };
  const favorites = [
    favorite,
    ...(['prism', 'atlas', 'wire'] as const).map((style3D) => ({
      ...favorite,
      id: style3D,
      look: { ...favorite.look, style3D },
    })),
  ];
  await ann.mutation(api.preferences.set, { theme: {}, storyLength: 20, maxHr: null, favorites });
  expect((await ann.query(api.preferences.get, {}))?.favorites).toEqual(favorites);
});

describe('disconnect, deauthorize, delete', () => {
  test('Disconnect revokes and deletes the connection and lap roles; the account and preferences stay', async () => {
    const { t, as } = setup();
    const ann = as('ann');
    await connect(ann, 'code-athlete-1');
    await ann.mutation(api.preferences.set, { theme: { run: 'x' }, storyLength: 20, maxHr: 190, favorites: [] });
    await ann.mutation(api.workouts.set, { activities: '11', roles: ['main'] });
    await ann.action(api.strava.disconnect, {});
    expect(revoked).toEqual(['refresh-1']);
    expect(await connections(t)).toHaveLength(0);
    expect(await workouts(t)).toHaveLength(0);
    expect(await ann.query(api.users.me, {})).toEqual({ name: 'ann', email: 'ann@example.com' });
    expect(await ann.query(api.preferences.get, {})).toEqual({
      theme: { run: 'x' },
      storyLength: 20,
      maxHr: 190,
      favorites: [],
      effects: null,
      weather: null,
      mapNames: null,
    });
  });

  test("Strava's deauthorize webhook deletes the athlete's connection and lap roles", async () => {
    const { t, as } = setup();
    await connect(as('ann'), 'code-athlete-1');
    await as('ann').mutation(api.workouts.set, { activities: '11', roles: ['main'] });
    const res = await t.fetch('/strava/webhook', {
      method: 'POST',
      body: JSON.stringify({
        object_type: 'athlete',
        object_id: 1,
        aspect_type: 'update',
        owner_id: 1,
        updates: { authorized: 'false' },
      }),
    });
    expect(res.status).toBe(200);
    expect(await connections(t)).toHaveLength(0);
    expect(await workouts(t)).toHaveLength(0);
  });

  test('deleting an activity on Strava deletes the lap roles saved for it; other events are only acknowledged', async () => {
    const { t, as } = setup();
    const ann = as('ann');
    await connect(ann, 'code-athlete-1');
    await ann.mutation(api.workouts.set, { activities: '9', roles: ['warmup', 'main'] });
    await ann.mutation(api.workouts.set, { activities: '8+9', roles: ['main'] });
    await ann.mutation(api.workouts.set, { activities: '10', roles: ['main', 'rest'] });
    const event = (aspect_type: string) =>
      t.fetch('/strava/webhook', {
        method: 'POST',
        body: JSON.stringify({ object_type: 'activity', object_id: 9, aspect_type, owner_id: 1 }),
      });
    expect((await event('update')).status).toBe(200);
    expect(await workouts(t)).toHaveLength(3);
    expect((await event('delete')).status).toBe(200);
    expect((await workouts(t)).map((w) => w.activities)).toEqual(['10']);
    expect(await connections(t)).toHaveLength(1);
  });

  test('the subscription check echoes the challenge only with the verify token', async () => {
    const { t } = setup();
    const ok = await t.fetch('/strava/webhook?hub.mode=subscribe&hub.verify_token=verify&hub.challenge=abc');
    expect(await ok.json()).toEqual({ 'hub.challenge': 'abc' });
    const bad = await t.fetch('/strava/webhook?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=abc');
    expect(bad.status).toBe(403);
  });

  test('Delete account removes everything here and the WorkOS user', async () => {
    const { t, as } = setup();
    const ann = as('ann');
    await connect(ann, 'code-athlete-1');
    await ann.mutation(api.preferences.set, { theme: {}, storyLength: 30, maxHr: null, favorites: [] });
    await ann.mutation(api.workouts.set, { activities: '11', roles: ['main'] });
    await ann.action(api.users.deleteAccount, {});
    expect(revoked).toEqual(['refresh-1']);
    expect(workosDeleted).toEqual(['user_ann']);
    const left = await t.run(async (ctx) => ({
      users: await ctx.db.query('users').collect(),
      connections: await ctx.db.query('stravaConnections').collect(),
      preferences: await ctx.db.query('preferences').collect(),
      workouts: await ctx.db.query('workouts').collect(),
    }));
    expect(left).toEqual({ users: [], connections: [], preferences: [], workouts: [] });
  });
});

describe('lap roles', () => {
  test('are kept per story and only for their owner', async () => {
    const { as } = setup();
    const ann = as('ann');
    const bo = as('bo');
    await ann.mutation(api.users.ensure, {});
    await bo.mutation(api.users.ensure, {});
    await ann.mutation(api.workouts.set, { activities: '11+12', roles: ['warmup', 'main', 'rest'] });
    await ann.mutation(api.workouts.set, { activities: '11+12', roles: ['warmup', 'main', 'cooldown'] });
    expect(await ann.query(api.workouts.get, { activities: '11+12' })).toEqual({
      roles: ['warmup', 'main', 'cooldown'],
      groups: null,
    });
    expect(await ann.query(api.workouts.get, { activities: '11' })).toBeNull();
    expect(await bo.query(api.workouts.get, { activities: '11+12' })).toBeNull();
  });

  test('refuse a malformed story key and signed-out callers', async () => {
    const { t, as } = setup();
    const ann = as('ann');
    await ann.mutation(api.users.ensure, {});
    await expect(ann.mutation(api.workouts.set, { activities: 'sample', roles: ['main'] })).rejects.toThrow();
    await expect(t.mutation(api.workouts.set, { activities: '11', roles: ['main'] })).rejects.toThrow();
  });
});

test('maskEmail', async () => {
  const { maskEmail } = await import('./strava');
  expect(maskEmail('harry@gmail.com')).toBe('h•••@gmail.com');
  expect(maskEmail('')).toBe('•••');
});
