// The website's and the apps' stores against mocked RevenueCat SDKs: who they configure as, what they sell,
// cancelling, and that the apps offer Restore Purchases and the website does not.
import { describe, expect, test, vi } from 'vite-plus/test';

vi.mock('@revenuecat/purchases-js', () => {
  class PurchasesError extends Error {
    constructor(readonly errorCode: number) {
      super('rc');
    }
  }
  return { ErrorCode: { UserCancelledError: 1 }, PurchasesError };
});
vi.mock('@revenuecat/purchases-capacitor', () => ({ PURCHASES_ERROR_CODE: { PURCHASE_CANCELLED_ERROR: '1' } }));

const { PurchasesError } = (await import('@revenuecat/purchases-js')) as unknown as {
  PurchasesError: new (code: number) => Error;
};
const { createWebStore } = await import('./web');
const { createNativeStore } = await import('./native');

const user = { id: 'user_ann', email: 'ann@example.com' };
const lifetime = { identifier: '$rc_lifetime' };

function fakeWeb(opts: { offering?: boolean; cancel?: boolean; entitled?: boolean } = {}) {
  let configuredAs: string | null = null;
  const instance = {
    getAppUserId: () => configuredAs,
    changeUser: vi.fn(async (id: string) => void (configuredAs = id)),
    getOfferings: vi.fn(async () => ({
      current:
        opts.offering === false
          ? null
          : {
              lifetime: { ...lifetime, webBillingProduct: { currentPrice: { formattedPrice: '€4.99' } } },
              availablePackages: [],
            },
    })),
    purchase: vi.fn(async () => {
      if (opts.cancel) throw new PurchasesError(1);
      return {};
    }),
    getCustomerInfo: vi.fn(async () => ({ entitlements: { active: opts.entitled ? { premium: {} } : {} } })),
  };
  const sdk = {
    isConfigured: () => configuredAs !== null,
    getSharedInstance: () => instance,
    configure: vi.fn(({ appUserId }: { appUserId: string }) => {
      configuredAs = appUserId;
      return instance;
    }),
  };
  return { sdk, instance };
}

describe('website store (purchases-js, Paddle)', () => {
  test('configures with the WorkOS user id, shows the store price, buys the lifetime package with the email', async () => {
    const { sdk, instance } = fakeWeb();
    const store = createWebStore(sdk as never, 'rcb_test', user);
    expect(store.kind).toBe('web');
    expect(store.restore).toBe(null);
    expect(await store.offer()).toEqual({ price: '€4.99' });
    expect(sdk.configure).toHaveBeenCalledWith({ apiKey: 'rcb_test', appUserId: 'user_ann' });
    expect(await store.buy()).toBe('bought');
    expect(instance.purchase).toHaveBeenCalledWith(
      expect.objectContaining({ rcPackage: expect.objectContaining(lifetime), customerEmail: 'ann@example.com' }),
    );
    expect(sdk.configure).toHaveBeenCalledTimes(1);
  });

  test('another account on the same page switches user instead of buying for the last one', async () => {
    const { sdk, instance } = fakeWeb();
    await createWebStore(sdk as never, 'k', user).offer();
    await createWebStore(sdk as never, 'k', { id: 'user_bo', email: '' }).offer();
    expect(instance.changeUser).toHaveBeenCalledWith('user_bo');
  });

  test('closing the checkout is a cancel, not an error; no offering means not on sale', async () => {
    expect(await createWebStore(fakeWeb({ cancel: true }).sdk as never, 'k', user).buy()).toBe('cancelled');
    const none = createWebStore(fakeWeb({ offering: false }).sdk as never, 'k', user);
    expect(await none.offer()).toBe(null);
    await expect(none.buy()).rejects.toThrow('not on sale');
  });

  test('the hint reads the SDK customer info', async () => {
    expect(await createWebStore(fakeWeb({ entitled: true }).sdk as never, 'k', user).hint()).toBe(true);
    expect(await createWebStore(fakeWeb().sdk as never, 'k', user).hint()).toBe(false);
  });
});

function fakeNative(opts: { configuredAs?: string; cancel?: boolean } = {}) {
  let configuredAs = opts.configuredAs ?? null;
  const pkg = { identifier: '$rc_lifetime', product: { priceString: '4,99 €' } };
  return {
    pkg,
    sdk: {
      isConfigured: vi.fn(async () => ({ isConfigured: configuredAs !== null })),
      configure: vi.fn(async ({ appUserID }: { appUserID: string }) => void (configuredAs = appUserID)),
      getAppUserID: vi.fn(async () => ({ appUserID: configuredAs ?? '' })),
      logIn: vi.fn(async ({ appUserID }: { appUserID: string }) => {
        configuredAs = appUserID;
        return { customerInfo: {}, created: false };
      }),
      getOfferings: vi.fn(async () => ({ current: { lifetime: pkg, availablePackages: [pkg] }, all: {} })),
      purchasePackage: vi.fn(async () => {
        if (opts.cancel) throw Object.assign(new Error('cancelled'), { code: '1', userCancelled: true });
        return {};
      }),
      restorePurchases: vi.fn(async () => ({ customerInfo: {} })),
      getCustomerInfo: vi.fn(async () => ({ customerInfo: { entitlements: { active: { premium: {} } } } })),
    },
  };
}

describe('app store (purchases-capacitor: StoreKit, Play Billing)', () => {
  test('configures once with the WorkOS user id, sells the lifetime package at the store price', async () => {
    const { sdk, pkg } = fakeNative();
    const store = createNativeStore(sdk as never, 'appl_test', user, 'app_store');
    expect(await store.offer()).toEqual({ price: '4,99 €' });
    expect(await store.buy()).toBe('bought');
    expect(sdk.configure).toHaveBeenCalledTimes(1);
    expect(sdk.configure).toHaveBeenCalledWith({ apiKey: 'appl_test', appUserID: 'user_ann' });
    expect(sdk.purchasePackage).toHaveBeenCalledWith({ aPackage: pkg });
  });

  test('Restore Purchases is there and calls the SDK', async () => {
    const { sdk } = fakeNative();
    const store = createNativeStore(sdk as never, 'goog_test', user, 'play_store');
    expect(store.restore).not.toBe(null);
    await store.restore!();
    expect(sdk.restorePurchases).toHaveBeenCalledTimes(1);
    expect(await store.hint()).toBe(true);
  });

  test('a different account signed in on the device logs in to RevenueCat as that account', async () => {
    const { sdk } = fakeNative({ configuredAs: 'user_bo' });
    await createNativeStore(sdk as never, 'k', user, 'app_store').offer();
    expect(sdk.configure).not.toHaveBeenCalled();
    expect(sdk.logIn).toHaveBeenCalledWith({ appUserID: 'user_ann' });
  });

  test('closing the App Store sheet is a cancel', async () => {
    const { sdk } = fakeNative({ cancel: true });
    expect(await createNativeStore(sdk as never, 'k', user, 'app_store').buy()).toBe('cancelled');
  });
});
