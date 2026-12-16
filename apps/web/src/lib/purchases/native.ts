// The apps' store: RevenueCat's Capacitor plugin over StoreKit (iOS) and Play Billing (Android). Configured with
// the WorkOS user id as the app user id, so RevenueCat never makes an anonymous customer; another account
// signing in on the same device switches with logIn.

import {
  PURCHASES_ERROR_CODE,
  type PurchasesOfferings,
  type PurchasesPackage,
  type PurchasesPlugin,
} from '@revenuecat/purchases-capacitor';
import { PREMIUM_ENTITLEMENT } from '@endou/core/story/premium';
import type { PremiumStore, StoreUser } from './store';

export type NativeSdk = Pick<
  PurchasesPlugin,
  | 'isConfigured'
  | 'configure'
  | 'getAppUserID'
  | 'logIn'
  | 'getOfferings'
  | 'purchasePackage'
  | 'restorePurchases'
  | 'getCustomerInfo'
>;

export const premiumPackage = (offerings: PurchasesOfferings): PurchasesPackage | null =>
  offerings.current?.lifetime ?? offerings.current?.availablePackages[0] ?? null;

const cancelled = (e: unknown) =>
  (e as { code?: string })?.code === PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR ||
  (e as { userCancelled?: boolean })?.userCancelled === true;

export function createNativeStore(
  sdk: NativeSdk,
  apiKey: string,
  user: StoreUser,
  kind: 'app_store' | 'play_store',
): PremiumStore {
  let ready: Promise<void> | null = null;
  const configured = () =>
    (ready ??= (async () => {
      if (!(await sdk.isConfigured()).isConfigured) return sdk.configure({ apiKey, appUserID: user.id });
      if ((await sdk.getAppUserID()).appUserID !== user.id) await sdk.logIn({ appUserID: user.id });
    })().catch((e: unknown) => {
      ready = null;
      throw e;
    }));
  const pkg = async () => {
    await configured();
    return premiumPackage(await sdk.getOfferings());
  };
  return {
    kind,
    offer: async () => {
      const p = await pkg();
      return p ? { price: p.product.priceString } : null;
    },
    buy: async () => {
      const p = await pkg();
      if (!p) throw new Error('Premium is not available in this store yet.');
      try {
        await sdk.purchasePackage({ aPackage: p });
        return 'bought';
      } catch (e) {
        if (cancelled(e)) return 'cancelled';
        throw e;
      }
    },
    restore: async () => {
      await configured();
      await sdk.restorePurchases();
    },
    hint: async () => {
      await configured();
      return PREMIUM_ENTITLEMENT in (await sdk.getCustomerInfo()).customerInfo.entitlements.active;
    },
  };
}
