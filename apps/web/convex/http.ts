// Strava's webhook. Deauthorizations delete the athlete's connection (Policy 7.4) and deleted activities their
// saved lap roles; other activity events are only acknowledged. Strava wants a 200 within two seconds.

import { httpRouter } from 'convex/server';
import { internal } from './_generated/api';
import { httpAction } from './_generated/server';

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

export default http;
