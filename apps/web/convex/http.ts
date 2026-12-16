// RevenueCat's webhook (bottom) sets Premium. Strava's webhook. Deauthorizations delete the athlete's connection (Policy 7.4) and deleted activities their
// saved lap roles; other activity events are only acknowledged. Strava wants a 200 within two seconds.

import { httpRouter } from 'convex/server';
import { internal } from './_generated/api';
import { httpAction } from './_generated/server';
import { revenueCatConfigured, sameSecret, usersIn, type RevenueCatEvent } from './lib/revenuecat';
import { syncFromRevenueCat } from './premium';

type WebhookEvent = {
  object_type: 'activity' | 'athlete';
  object_id: number;
  aspect_type: 'create' | 'update' | 'delete';
  owner_id: number;
  updates?: Record<string, string>;
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const http = httpRouter();

http.route({
  path: '/strava/webhook',
  method: 'GET',
  // Strava's subscription check: echo hub.challenge when the verify token matches.
  handler: httpAction(async (_ctx, request) => {
    const p = new URL(request.url).searchParams;
    const token = process.env.STRAVA_WEBHOOK_VERIFY_TOKEN;
    if (!token || p.get('hub.mode') !== 'subscribe' || p.get('hub.verify_token') !== token) {
      return json({ error: 'Forbidden' }, 403);
    }
    return json({ 'hub.challenge': p.get('hub.challenge') ?? '' });
  }),
});

http.route({
  path: '/strava/webhook',
  method: 'POST',
  handler: httpAction(async (ctx, request) => {
    const event = (await request.json().catch(() => null)) as WebhookEvent | null;
    if (!event || typeof event.owner_id !== 'number') return json({ error: 'Bad event.' }, 400);
    if (event.object_type === 'athlete' && event.updates?.authorized === 'false') {
      await ctx.runMutation(internal.strava.forgetAthlete, { athleteId: event.owner_id });
    }
    if (event.object_type === 'activity' && event.aspect_type === 'delete') {
      await ctx.runMutation(internal.workouts.forgetActivity, {
        athleteId: event.owner_id,
        activityId: event.object_id,
      });
    }
    return json({ ok: true });
  }),
});

// RevenueCat: every purchase, refund, revocation and transfer of Premium, from any store. The Authorization header
// must equal REVENUECAT_WEBHOOK_AUTH exactly. RevenueCat retries anything but a 200 for about 80 minutes, so a
// failed read from RevenueCat answers 503; an event for nobody we know (a deleted account, another
// deployment's users) is acknowledged and dropped.
http.route({
  path: '/revenuecat/webhook',
  method: 'POST',
  handler: httpAction(async (ctx, request) => {
    const expected = process.env.REVENUECAT_WEBHOOK_AUTH;
    if (!expected) return json({ error: 'Not configured.' }, 503);
    if (!sameSecret(request.headers.get('authorization'), expected)) return json({ error: 'Unauthorized' }, 401);
    const body = (await request.json().catch(() => null)) as { event?: RevenueCatEvent } | null;
    const event = body?.event;
    if (!event || typeof event.type !== 'string') return json({ error: 'Bad event.' }, 400);
    if (event.type === 'TEST') return json({ ok: true });
    const users = await ctx.runQuery(internal.premium.knownUsers, { ids: usersIn(event) });
    if (users.length === 0) return json({ ok: true, ignored: true });
    if (!revenueCatConfigured()) return json({ error: 'Not configured.' }, 503);
    try {
      await syncFromRevenueCat(ctx, users);
    } catch {
      return json({ error: 'RevenueCat could not be read; retry.' }, 503);
    }
    return json({ ok: true });
  }),
});

export default http;
