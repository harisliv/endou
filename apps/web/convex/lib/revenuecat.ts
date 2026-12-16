// RevenueCat's REST API (v1), server-side only, with the secret key REVENUECAT_SECRET_API_KEY.
// RevenueCat is the one record of who has Premium: Convex never trusts a webhook body or a client for the
// entitlement, it reads the customer here (as RevenueCat recommends after every webhook).
// https://www.revenuecat.com/docs/api-v1

import { PREMIUM_ENTITLEMENT } from '@endou/core/story/premium';

const API = 'https://api.revenuecat.com/v1';

export type Entitlement = {
  active: boolean;
  store?: string;
  productId?: string;
  since?: number;
};

type Subscriber = {
  entitlements?: Record<
    string,
    {
      expires_date?: string | null;
      grace_period_expires_date?: string | null;
      product_identifier?: string;
      purchase_date?: string;
    }
  >;
  non_subscriptions?: Record<string, { store?: string }[]>;
  subscriptions?: Record<string, { store?: string }>;
};

function secretKey(): string {
  const key = process.env.REVENUECAT_SECRET_API_KEY;
  if (!key) throw new Error('REVENUECAT_SECRET_API_KEY is not set');
  return key;
}

export const revenueCatConfigured = () => !!process.env.REVENUECAT_SECRET_API_KEY;

const time = (iso: string | null | undefined) => (iso ? Date.parse(iso) : NaN);

/** Reads the Premium entitlement from one subscriber object; expired ones count as not active. */
export function entitlementOf(subscriber: Subscriber, now = Date.now()): Entitlement {
  const e = subscriber.entitlements?.[PREMIUM_ENTITLEMENT];
  if (!e) return { active: false };
  const expires = time(e.expires_date);
  const grace = time(e.grace_period_expires_date);
  // A one-time unlock has no expiry; a refund removes the entitlement or sets its expiry to the refund time.
  const active = e.expires_date == null || expires > now || grace > now;
  const productId = e.product_identifier;
  const store = productId
    ? (subscriber.non_subscriptions?.[productId]?.at(-1)?.store ?? subscriber.subscriptions?.[productId]?.store)
    : undefined;
  const since = time(e.purchase_date);
  return { active, productId, store, since: Number.isNaN(since) ? undefined : since };
}

/**
 * The customer's Premium entitlement. GET /subscribers creates a customer that doesn't exist yet, so only
 * call it for users who bought, restored, or that a webhook named.
 */
export async function fetchEntitlement(appUserId: string): Promise<Entitlement> {
  const res = await fetch(`${API}/subscribers/${encodeURIComponent(appUserId)}`, {
    headers: { authorization: `Bearer ${secretKey()}`, accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`RevenueCat refused to read the customer (${res.status}).`);
  const body = (await res.json()) as { subscriber?: Subscriber };
  return entitlementOf(body.subscriber ?? {});
}

/** Delete account: RevenueCat deletes the customer (queued on their side); a customer it never had is fine. */
export async function deleteCustomer(appUserId: string): Promise<void> {
  const res = await fetch(`${API}/subscribers/${encodeURIComponent(appUserId)}`, {
    method: 'DELETE',
    headers: { authorization: `Bearer ${secretKey()}` },
  });
  if (!res.ok && res.status !== 404) throw new Error(`RevenueCat refused to delete the customer (${res.status}).`);
}

/** Compares the webhook's Authorization header with the configured value without leaking where they differ. */
export function sameSecret(given: string | null, expected: string): boolean {
  if (given === null) return false;
  const a = new TextEncoder().encode(given);
  const b = new TextEncoder().encode(expected);
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

/** RevenueCat's webhook body (`{ api_version, event }`), the fields we read. */
export type RevenueCatEvent = {
  id?: string;
  type?: string;
  app_user_id?: string;
  original_app_user_id?: string;
  aliases?: string[];
  transferred_from?: string[];
  transferred_to?: string[];
  entitlement_ids?: string[] | null;
  environment?: string;
};

/**
 * Every app user id an event touches. A TRANSFER names only `transferred_from` and `transferred_to`;
 * other events the user and their aliases. RevenueCat's own anonymous ids never match a user here.
 */
export function usersIn(event: RevenueCatEvent): string[] {
  const ids = [
    event.app_user_id,
    event.original_app_user_id,
    ...(event.aliases ?? []),
    ...(event.transferred_from ?? []),
    ...(event.transferred_to ?? []),
  ];
  return [...new Set(ids.filter((id): id is string => typeof id === 'string' && id !== '' && !id.startsWith('$RC')))];
}
