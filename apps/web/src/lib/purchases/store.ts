// Where Premium is bought: Apple's or Google's in-app purchase in the apps, Paddle (through RevenueCat's web SDK)
// on the website. All three sell the same RevenueCat entitlement, `premium`, under the WorkOS user id, so a
// purchase anywhere unlocks every platform. Whatever a store says here is only a display hint: Convex's
// `premium.status` (set from RevenueCat by the webhook or `premium.refresh`) decides.
//
// The apps never mention buying on the web (Apple guideline 3.1.3(b), and no link or note outside the US
// storefront): the native store only ever offers in-app purchase and Restore Purchases.

import { isNativeApp } from '../native/plugin';

/** The Premium product as this store sells it; the price comes from the store dashboard, never from code. */
export type Offer = { price: string };

export type BuyResult = 'bought' | 'cancelled';

export interface PremiumStore {
  /** Which store this is, for the sheet's wording. */
  kind: 'app_store' | 'play_store' | 'web' | 'test';
  /** The Premium product, or null when the store has none set up for this app yet. */
  offer(): Promise<Offer | null>;
  /** Opens the store's own purchase sheet (StoreKit, Play Billing, Paddle checkout). */
  buy(): Promise<BuyResult>;
  /** Restore Purchases (Apple requires it in the apps); null on the website, where purchases follow the account. */
  restore: (() => Promise<void>) | null;
  /** The SDK's own customer info: whether it already sees the entitlement. A hint for the sheet, nothing more. */
  hint(): Promise<boolean>;
}

export type StoreUser = { id: string; email: string };

/** The public RevenueCat SDK keys (public by design: they ship in the bundle; the secret key lives in Convex). */
export const REVENUECAT_KEYS = {
  web: import.meta.env.VITE_REVENUECAT_WEB_KEY ?? '',
  apple: import.meta.env.VITE_REVENUECAT_APPLE_KEY ?? '',
  google: import.meta.env.VITE_REVENUECAT_GOOGLE_KEY ?? '',
};

/** The store for this platform, or null when its RevenueCat key isn't set (Premium is not on sale here yet). */
export async function storeFor(user: StoreUser): Promise<PremiumStore | null> {
  if (isNativeApp()) {
    const { Capacitor } = await import('@capacitor/core');
    const ios = Capacitor.getPlatform() === 'ios';
    const key = ios ? REVENUECAT_KEYS.apple : REVENUECAT_KEYS.google;
    if (!key) return null;
    const { createNativeStore } = await import('./native');
    const { Purchases } = await import('@revenuecat/purchases-capacitor');
    return createNativeStore(Purchases, key, user, ios ? 'app_store' : 'play_store');
  }
  if (!REVENUECAT_KEYS.web) return null;
  const { createWebStore } = await import('./web');
  const { Purchases } = await import('@revenuecat/purchases-js');
  return createWebStore(Purchases, REVENUECAT_KEYS.web, user);
}
