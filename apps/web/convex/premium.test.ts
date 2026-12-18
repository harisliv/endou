// Premium: RevenueCat's webhook, the refresh after a purchase, what the app reads, the server-side check on
// saved preferences, and Delete account, against an in-memory Convex with RevenueCat's REST API mocked.

import rateLimiter from '@convex-dev/rate-limiter/test';
import { convexTest } from 'convex-test';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vite-plus/test';
import { api } from './_generated/api';
import schema from './schema';

// Nothing is Premium in production yet; these tests use the made-up entries (two effects and image export).
vi.mock('@endou/core/story/premium', async (original) => {
  const real = await original<typeof import('@endou/core/story/premium')>();
  return { ...real, PREMIUM_ITEMS: real.TEST_PREMIUM_ITEMS };
});

const modules = import.meta.glob('./**/*.ts');
const AUTH = 'Bearer whsec-test';
const RC = 'https://api.revenuecat.com/v1/subscribers/';

/** What the mocked RevenueCat holds: app user id → Premium bought (ms) or null. */
let customers: Map<string, { since: number; store: string; refunded?: boolean }>;
let reads: string[];
let deleted: string[];
let revenueCatDown: boolean;

function mockApis() {
  customers = new Map();
  reads = [];
  deleted = [];
  revenueCatDown = false;
  vi.stubGlobal('fetch', async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.startsWith(RC)) {
      expect(new Headers(init?.headers).get('authorization')).toBe('Bearer sk_test');
      const id = decodeURIComponent(url.slice(RC.length));
      if (init?.method === 'DELETE') {
        deleted.push(id);
        return customers.delete(id)
          ? Response.json({ app_user_id: id, deleted: true })
          : new Response('', { status: 404 });
      }
      reads.push(id);
      if (revenueCatDown) return new Response('', { status: 500 });
      const c = customers.get(id);
      const purchase = c && new Date(c.since).toISOString();
      return Response.json({
        subscriber: {
          entitlements: c
            ? {
                premium: {
                  // A refunded one-time purchase keeps its entry with the refund time as its expiry.
                  expires_date: c.refunded ? new Date(c.since + 1000).toISOString() : null,
                  grace_period_expires_date: null,
                  product_identifier: 'endou_premium',
                  purchase_date: purchase,
                },
              }
            : {},
          non_subscriptions: c ? { endou_premium: [{ id: 'tx1', store: c.store, purchase_date: purchase }] } : {},
          subscriptions: {},
        },
      });
    }
    if (url.startsWith('https://api.workos.com/user_management/users/')) return new Response(null, { status: 204 });
    throw new Error(`Unexpected fetch ${url}`);
  });
}

beforeEach(() => {
  vi.stubEnv('REVENUECAT_WEBHOOK_AUTH', AUTH);
  vi.stubEnv('REVENUECAT_SECRET_API_KEY', 'sk_test');
  vi.stubEnv('WORKOS_API_KEY', 'sk_workos');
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
  const premiumOf = (name: string) =>
    t.run(async (ctx) => {
      const u = await ctx.db
        .query('users')
        .withIndex('by_workos', (q) => q.eq('workosUserId', `user_${name}`))
        .unique();
      return u?.premium?.active ?? null;
    });
  const webhook = (event: Record<string, unknown>, auth: string | null = AUTH) =>
    t.fetch('/revenuecat/webhook', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(auth === null ? {} : { authorization: auth }) },
      body: JSON.stringify({ api_version: '1.0', event }),
    });
  return { t, as, premiumOf, webhook };
}

const purchase = (user: string, id = 'evt-1', store = 'APP_STORE') => ({
  id,
  type: 'NON_RENEWING_PURCHASE',
  app_user_id: `user_${user}`,
  original_app_user_id: `user_${user}`,
  aliases: [`user_${user}`],
  entitlement_ids: ['premium'],
  product_id: 'endou_premium',
  store,
  environment: 'SANDBOX',
  event_timestamp_ms: Date.now(),
});

describe('RevenueCat webhook', () => {
  test('a purchase sets Premium from what RevenueCat says, and the app reads it', async () => {
    const { as, premiumOf, webhook } = setup();
    const ann = as('ann');
    await ann.mutation(api.users.ensure, {});
    expect(await ann.query(api.premium.status, {})).toEqual({ active: false, store: null });
    customers.set('user_ann', { since: Date.now(), store: 'app_store' });
    const res = await webhook(purchase('ann'));
    expect(res.status).toBe(200);
    expect(reads).toEqual(['user_ann']);
    expect(await premiumOf('ann')).toBe(true);
    expect(await ann.query(api.premium.status, {})).toEqual({ active: true, store: 'app_store' });
  });

  test('a refund removes Premium', async () => {
    const { as, premiumOf, webhook } = setup();
    await as('ann').mutation(api.users.ensure, {});
    customers.set('user_ann', { since: Date.now() - 60_000, store: 'paddle' });
    await webhook(purchase('ann', 'evt-1', 'PADDLE'));
    expect(await premiumOf('ann')).toBe(true);
    customers.set('user_ann', { since: Date.now() - 60_000, store: 'paddle', refunded: true });
    const res = await webhook({
      ...purchase('ann', 'evt-2', 'PADDLE'),
      type: 'CANCELLATION',
      cancel_reason: 'CUSTOMER_SUPPORT',
    });
    expect(res.status).toBe(200);
    expect(await premiumOf('ann')).toBe(false);
  });

  test('a revocation that removes the entitlement entirely removes Premium', async () => {
    const { as, premiumOf, webhook } = setup();
    await as('ann').mutation(api.users.ensure, {});
    customers.set('user_ann', { since: Date.now(), store: 'play_store' });
    await webhook(purchase('ann'));
    customers.delete('user_ann');
    await webhook({ ...purchase('ann', 'evt-2'), type: 'EXPIRATION' });
    expect(await premiumOf('ann')).toBe(false);
  });

  test('a duplicate delivery changes nothing and is acknowledged', async () => {
    const { as, premiumOf, webhook } = setup();
    await as('ann').mutation(api.users.ensure, {});
    customers.set('user_ann', { since: Date.now(), store: 'app_store' });
    const event = purchase('ann', 'evt-dup');
    expect((await webhook(event)).status).toBe(200);
    expect((await webhook(event)).status).toBe(200);
    expect(await premiumOf('ann')).toBe(true);
  });

  test('a late copy of the purchase after the refund cannot bring Premium back', async () => {
    const { as, premiumOf, webhook } = setup();
    await as('ann').mutation(api.users.ensure, {});
    customers.set('user_ann', { since: Date.now() - 60_000, store: 'app_store', refunded: true });
    await webhook({ ...purchase('ann', 'evt-2'), type: 'CANCELLATION', cancel_reason: 'CUSTOMER_SUPPORT' });
    // The purchase event is retried after the refund: RevenueCat is read again and still says refunded.
    await webhook(purchase('ann', 'evt-1'));
    expect(await premiumOf('ann')).toBe(false);
  });

  test('an older read never overwrites a newer one', async () => {
    const { t, as, premiumOf } = setup();
    await as('ann').mutation(api.users.ensure, {});
    const { internal } = await import('./_generated/api');
    await t.mutation(internal.premium.apply, { workosUserId: 'user_ann', active: false, checkedAt: 2000 });
    await t.mutation(internal.premium.apply, { workosUserId: 'user_ann', active: true, checkedAt: 1000 });
    expect(await premiumOf('ann')).toBe(false);
  });

  test('a transfer moves Premium from one account to the other', async () => {
    const { as, premiumOf, webhook } = setup();
    await as('ann').mutation(api.users.ensure, {});
    await as('bo').mutation(api.users.ensure, {});
    customers.set('user_ann', { since: Date.now(), store: 'app_store' });
    await webhook(purchase('ann'));
    expect(await premiumOf('ann')).toBe(true);
    // Bo restored the same Apple purchase while signed in to his own account.
    customers.delete('user_ann');
    customers.set('user_bo', { since: Date.now(), store: 'app_store' });
    const res = await webhook({
      id: 'evt-t',
      type: 'TRANSFER',
      transferred_from: ['user_ann'],
      transferred_to: ['user_bo'],
      store: 'APP_STORE',
      environment: 'SANDBOX',
      event_timestamp_ms: Date.now(),
    });
    expect(res.status).toBe(200);
    expect(await premiumOf('ann')).toBe(false);
    expect(await premiumOf('bo')).toBe(true);
  });

  test('a wrong or missing Authorization header is refused and changes nothing', async () => {
    const { as, premiumOf, webhook } = setup();
    await as('ann').mutation(api.users.ensure, {});
    customers.set('user_ann', { since: Date.now(), store: 'app_store' });
    expect((await webhook(purchase('ann'), 'Bearer nope')).status).toBe(401);
    expect((await webhook(purchase('ann'), AUTH + 'x')).status).toBe(401);
    expect((await webhook(purchase('ann'), null)).status).toBe(401);
    expect(reads).toEqual([]);
    expect(await premiumOf('ann')).toBe(null);
  });

  test('no webhook secret configured: refused, so nobody can set Premium', async () => {
    const { webhook } = setup();
    vi.stubEnv('REVENUECAT_WEBHOOK_AUTH', '');
    expect((await webhook(purchase('ann'), '')).status).toBe(503);
  });

  test('an unknown or anonymous user is acknowledged and dropped, without reading RevenueCat', async () => {
    const { t, webhook } = setup();
    customers.set('user_ghost', { since: Date.now(), store: 'app_store' });
    expect((await webhook(purchase('ghost'))).status).toBe(200);
    expect(
      (
        await webhook({
          ...purchase('x'),
          app_user_id: '$RCAnonymousID:abc',
          original_app_user_id: '$RCAnonymousID:abc',
          aliases: [],
        })
      ).status,
    ).toBe(200);
    expect(reads).toEqual([]);
    expect(await t.run((ctx) => ctx.db.query('users').collect())).toEqual([]);
  });

  test('a malformed body is a 400; a TEST event is acknowledged', async () => {
    const { t, webhook } = setup();
    const bad = await t.fetch('/revenuecat/webhook', { method: 'POST', headers: { authorization: AUTH }, body: '{' });
    expect(bad.status).toBe(400);
    expect((await webhook({ id: 'x', type: 'TEST', app_user_id: 'user_ann' })).status).toBe(200);
    expect(reads).toEqual([]);
  });

  test('RevenueCat down: 503 so RevenueCat retries, and the flag is untouched', async () => {
    const { as, premiumOf, webhook } = setup();
    await as('ann').mutation(api.users.ensure, {});
    revenueCatDown = true;
    expect((await webhook(purchase('ann'))).status).toBe(503);
    expect(await premiumOf('ann')).toBe(null);
  });
});

describe('refresh, preferences, delete', () => {
  test('refresh reads the caller from RevenueCat right after a purchase; signed out is refused', async () => {
    const { t, as } = setup();
    const ann = as('ann');
    await ann.mutation(api.users.ensure, {});
    expect(await ann.action(api.premium.refresh, {})).toBe(false);
    customers.set('user_ann', { since: Date.now(), store: 'play_store' });
    expect(await ann.action(api.premium.refresh, {})).toBe(true);
    expect(await ann.query(api.premium.status, {})).toEqual({ active: true, store: 'play_store' });
    await expect(t.action(api.premium.refresh, {})).rejects.toThrow('Not signed in');
    expect(await t.query(api.premium.status, {})).toBe(null);
  });

  test('refresh is rate limited per user', async () => {
    const { as } = setup();
    const ann = as('ann');
    await ann.mutation(api.users.ensure, {});
    for (let i = 0; i < 5; i++) await ann.action(api.premium.refresh, {});
    await expect(ann.action(api.premium.refresh, {})).rejects.toThrow('Too many checks');
  });

  test('without Premium, Premium picks are not saved; with it they are; favorites are never touched', async () => {
    const { as, webhook } = setup();
    const ann = as('ann');
    await ann.mutation(api.users.ensure, {});
    const prefs = {
      theme: { run: 'run-afterglow', track: 'track-afterglow' },
      storyLength: 20,
      maxHr: null,
      favorites: [],
      effects: { laps: 'zoom', totals: 'pop' },
    };
    await ann.mutation(api.preferences.set, prefs);
    // The one theme is never Premium, so it is kept whole.
    expect((await ann.query(api.preferences.get, {}))?.theme).toEqual(prefs.theme);
    expect(await ann.query(api.preferences.get, {})).toMatchObject({
      storyLength: 20,
      effects: { laps: 'slide', totals: 'pop' },
    });
    customers.set('user_ann', { since: Date.now(), store: 'app_store' });
    await webhook(purchase('ann'));
    await ann.mutation(api.preferences.set, prefs);
    expect(await ann.query(api.preferences.get, {})).toMatchObject({
      theme: prefs.theme,
      effects: { laps: 'zoom', totals: 'pop' },
    });
  });

  test('Delete account deletes the Premium flag with the user, and the RevenueCat customer', async () => {
    const { t, as, webhook } = setup();
    const ann = as('ann');
    await ann.mutation(api.users.ensure, {});
    customers.set('user_ann', { since: Date.now(), store: 'app_store' });
    await webhook(purchase('ann'));
    await ann.action(api.users.deleteAccount, {});
    expect(deleted).toEqual(['user_ann']);
    expect(customers.has('user_ann')).toBe(false);
    expect(await t.run((ctx) => ctx.db.query('users').collect())).toEqual([]);
    // A late event for the deleted account is acknowledged and dropped.
    reads = [];
    expect((await webhook(purchase('ann', 'evt-late'))).status).toBe(200);
    expect(reads).toEqual([]);
  });
});
