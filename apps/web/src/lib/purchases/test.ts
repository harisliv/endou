// Development and preview builds only (`?premium-test`): a pretend store, so the Premium sheet, the locks and the
// buy and restore flows can be seen with no RevenueCat account. It never unlocks anything: Convex decides.

import type { PremiumStore } from './store';

export function createTestStore(kind: PremiumStore['kind'] = 'test', restore = true): PremiumStore {
  return {
    kind,
    offer: async () => ({ price: 'Test price' }),
    buy: async () => {
      await new Promise((ok) => setTimeout(ok, 400));
      return 'cancelled';
    },
    restore: restore ? async () => {} : null,
    hint: async () => false,
  };
}
