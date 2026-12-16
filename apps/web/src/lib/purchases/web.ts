// The website's store: RevenueCat's web SDK with its Paddle Billing integration, so `purchase()` opens Paddle's
// checkout (Paddle is the merchant of record). The RevenueCat app user id is the WorkOS user id.

import { ErrorCode, PurchasesError, type Offerings, type Package, type Purchases } from '@revenuecat/purchases-js';
import { PREMIUM_ENTITLEMENT } from '@endou/core/story/premium';
import type { PremiumStore, StoreUser } from './store';

/** The static side of `Purchases` we use, so tests can hand in a fake. */
export type WebSdk = {
  isConfigured(): boolean;
  getSharedInstance(): Purchases;
  configure(config: { apiKey: string; appUserId: string }): Purchases;
};

/** The one-time unlock: the offering's lifetime package, else its only package. */
export const premiumPackage = (offerings: Offerings): Package | null =>
  offerings.current?.lifetime ?? offerings.current?.availablePackages[0] ?? null;

export function createWebStore(sdk: WebSdk, apiKey: string, user: StoreUser): PremiumStore {
  const purchases = async (): Promise<Purchases> => {
    if (!sdk.isConfigured()) return sdk.configure({ apiKey, appUserId: user.id });
    const p = sdk.getSharedInstance();
    if (p.getAppUserId() !== user.id) await p.changeUser(user.id);
    return p;
  };
  const pkg = async () => premiumPackage(await (await purchases()).getOfferings());
  return {
    kind: 'web',
    offer: async () => {
      const p = await pkg();
      return p ? { price: p.webBillingProduct.currentPrice.formattedPrice } : null;
    },
    buy: async () => {
      const p = await pkg();
      if (!p) throw new Error('Premium is not on sale yet.');
      try {
        // The email is the account's, so Paddle doesn't ask for it again.
        await (await purchases()).purchase({ rcPackage: p, customerEmail: user.email || undefined });
        return 'bought';
      } catch (e) {
        if (e instanceof PurchasesError && e.errorCode === ErrorCode.UserCancelledError) return 'cancelled';
        throw e;
      }
    },
    restore: null,
    hint: async () => PREMIUM_ENTITLEMENT in (await (await purchases()).getCustomerInfo()).entitlements.active,
  };
}
