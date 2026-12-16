// Sends RevenueCat-shaped webhook events to a Convex deployment, as RevenueCat would (docs/launch/payments.md).
// No dependencies. For the dev deployment only: never point it at production.
//
//   REVENUECAT_WEBHOOK_AUTH=<the value set in Convex> node lab/payments/mock-revenuecat-webhook.mjs \
//     --site https://<dev-deployment>.convex.site --user <workos user id> --event purchase|refund|transfer|test|bad-auth
//
// `--to <workos user id>` is the receiving account for --event transfer. The handler never trusts the body for the
// entitlement: it re-reads the customer from RevenueCat's REST API, so a purchase event for a user who never
// bought in the RevenueCat sandbox still leaves Premium off. What this proves without RevenueCat: the route, the
// Authorization check, unknown users dropped, and (with REVENUECAT_SECRET_API_KEY set) the re-read.
import { randomUUID } from 'node:crypto';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const site = arg('site', process.env.VITE_CONVEX_SITE_URL);
const user = arg('user', 'user_mock');
const to = arg('to', 'user_mock_2');
const kind = arg('event', 'purchase');
const auth = process.env.REVENUECAT_WEBHOOK_AUTH ?? '';
if (!site) throw new Error('--site https://<deployment>.convex.site (or VITE_CONVEX_SITE_URL)');
if (/prod/i.test(site)) throw new Error('Refusing a URL that looks like production.');

const base = {
  id: randomUUID(),
  event_timestamp_ms: Date.now(),
  app_id: 'app_mock',
  environment: 'SANDBOX',
};
const purchase = {
  ...base,
  type: 'NON_RENEWING_PURCHASE',
  app_user_id: user,
  original_app_user_id: user,
  aliases: [user],
  entitlement_ids: ['premium'],
  product_id: 'endou_premium',
  store: 'APP_STORE',
  purchased_at_ms: Date.now(),
  expiration_at_ms: null,
  price: 4.99,
  currency: 'EUR',
};
const events = {
  purchase,
  refund: { ...purchase, type: 'CANCELLATION', cancel_reason: 'CUSTOMER_SUPPORT', price: -4.99 },
  transfer: { ...base, type: 'TRANSFER', transferred_from: [user], transferred_to: [to], store: 'APP_STORE' },
  test: { ...base, type: 'TEST', app_user_id: user },
  'bad-auth': purchase,
};
const event = events[kind];
if (!event) throw new Error(`--event ${Object.keys(events).join('|')}`);

const res = await fetch(new URL('/revenuecat/webhook', site), {
  method: 'POST',
  headers: { 'content-type': 'application/json', authorization: kind === 'bad-auth' ? 'Bearer wrong' : auth },
  body: JSON.stringify({ api_version: '1.0', event }),
});
console.log(`${kind}: ${res.status} ${await res.text()}`);
// Expected: purchase/refund/transfer 200 (ignored: true for a user the deployment doesn't know), test 200,
// bad-auth 401; 503 while REVENUECAT_WEBHOOK_AUTH or REVENUECAT_SECRET_API_KEY isn't set on the deployment.
