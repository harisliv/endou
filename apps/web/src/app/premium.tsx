// Premium in the app: whether the account has it (Convex's `premium.status`, never the client's own idea), which
// story picks are Premium (the catalogue in @endou/core/story/premium), and the Premium sheet where it is bought
// (App Store or Google Play in the apps, Paddle on the website) or restored (the apps).
//
// Premium is design, never data: a lock only ever sits on a theme, an effect, a format or a length, and only
// on exporting with it; previewing is free, and an athlete's own activities are never limited.

import {
  describePremium,
  lockedItems,
  PREMIUM_ITEMS,
  TEST_PREMIUM_ITEMS,
  type PremiumItem,
  type PremiumKey,
  type StoryPicks,
} from '@endou/core/story/premium';
import { Capacitor } from '@capacitor/core';
import { useAction, useConvexAuth, useQuery } from 'convex/react';
import { ConvexError } from 'convex/values';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Drawer, DrawerContent, DrawerTitle } from '@/components/ui/drawer';
import { api } from '../../convex/_generated/api';
import { isNativeApp } from '../lib/native/plugin';
import { storeFor, type Offer, type PremiumStore } from '../lib/purchases/store';
import { useAuth } from './auth';

const allowLab = import.meta.env.DEV || import.meta.env.VITE_VERCEL_ENV === 'preview';
const search = typeof location === 'undefined' ? new URLSearchParams() : new URLSearchParams(location.search);
/** `?premium-test` (development and preview builds): made-up Premium items and a pretend store. */
export const premiumTest = allowLab && search.has('premium-test');
/** `?premium-sheet`: open the sheet at launch (CI screenshots). */
const sheetAtLaunch = allowLab && search.has('premium-sheet');

type Premium = {
  /** The Premium items: empty in production until the owner decides (so nothing is locked or sold). */
  items: readonly PremiumKey[];
  /** Convex says this account has Premium. */
  active: boolean;
  /** Anything to show about Premium at all: something is Premium, or the account already has it. */
  visible: boolean;
  /** The Premium items a story uses that this account can't export; empty with Premium. */
  locked: (picks: StoryPicks) => PremiumItem[];
  isLocked: (item: PremiumItem) => boolean;
  openSheet: () => void;
};

const PremiumContext = createContext<Premium | null>(null);

export function usePremium(): Premium {
  const p = useContext(PremiumContext);
  if (!p) throw new Error('usePremium outside PremiumProvider');
  return p;
}

export function PremiumProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useConvexAuth();
  const status = useQuery(api.premium.status, isAuthenticated ? {} : 'skip');
  const [open, setOpen] = useState(sheetAtLaunch);
  const items = premiumTest ? TEST_PREMIUM_ITEMS : PREMIUM_ITEMS;
  const active = !!status?.active;
  const value = useMemo<Premium>(
    () => ({
      items,
      active,
      visible: items.length > 0 || active,
      locked: (picks) => (active ? [] : lockedItems(picks, items)),
      isLocked: (item) => !active && lockedItems(pickOf(item), items).length > 0,
      openSheet: () => setOpen(true),
    }),
    [items, active],
  );
  return (
    <PremiumContext.Provider value={value}>
      {children}
      <PremiumSheet open={open} onOpenChange={setOpen} premium={value} />
    </PremiumContext.Provider>
  );
}

function pickOf(item: PremiumItem): StoryPicks {
  switch (item.kind) {
    case 'theme':
      return { theme: item };
    case 'effect':
      return { effects: item.section === 'laps' ? { laps: item.id, totals: '' } : { laps: '', totals: item.id } };
    case 'format':
      return { format: item.format };
    case 'length':
      return { length: item.seconds };
  }
}

/** A small "Premium" tag for pickers. */
export function PremiumTag({ className = '' }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-full bg-[linear-gradient(135deg,#f6d365,#fda085)] px-1.5 py-px text-[10px] font-extrabold tracking-[0.06em] text-[#1d1206] uppercase ${className}`}
    >
      Premium
    </span>
  );
}

type Step =
  | { kind: 'idle' }
  | { kind: 'busy'; label: string }
  /** Paid; waiting for Convex to hear it from RevenueCat. `seen` is the store SDK's hint. */
  | { kind: 'confirming'; seen: boolean }
  | { kind: 'error'; message: string };

const plainMessage = (e: unknown) =>
  e instanceof ConvexError ? String(e.data) : e instanceof Error ? e.message : String(e);

function PremiumSheet({
  open,
  onOpenChange,
  premium,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  premium: Premium;
}) {
  const { user } = useAuth();
  const { isAuthenticated } = useConvexAuth();
  const refresh = useAction(api.premium.refresh);
  const [store, setStore] = useState<PremiumStore | null | undefined>(undefined);
  const [offer, setOffer] = useState<Offer | null | undefined>(undefined);
  const [step, setStep] = useState<Step>({ kind: 'idle' });
  const native = isNativeApp();
  const signedIn = premiumTest || (isAuthenticated && !!user);

  // The store loads only when the sheet opens, so nobody gets a RevenueCat customer just by visiting.
  useEffect(() => {
    if (!open || !signedIn || store !== undefined) return;
    const load = premiumTest
      ? import('../lib/purchases/test').then(({ createTestStore }) =>
          createTestStore(native ? (Capacitor.getPlatform() === 'ios' ? 'app_store' : 'play_store') : 'web', native),
        )
      : storeFor({ id: user!.id, email: user!.email });
    void load.then(setStore, () => setStore(null));
  }, [open, signedIn, store, user, native]);

  useEffect(() => {
    if (!store || offer !== undefined) return;
    void store.offer().then(setOffer, () => setOffer(null));
  }, [store, offer]);

  // Convex caught up: done.
  useEffect(() => {
    if (premium.active) setStep({ kind: 'idle' });
  }, [premium.active]);

  // Another account signed in: its own store customer.
  useEffect(() => {
    setStore(undefined);
    setOffer(undefined);
  }, [user?.id]);

  /** Paid or restored: Convex reads RevenueCat server-side now (the webhook would get there too, a little later). */
  const confirm = useCallback(async (): Promise<boolean> => {
    const seen = await store!.hint().catch(() => false);
    setStep({ kind: 'confirming', seen });
    if (premiumTest) return false;
    return await refresh().catch(() => false);
  }, [store, refresh]);

  const run = (label: string, f: () => Promise<void>) => async () => {
    setStep({ kind: 'busy', label });
    try {
      await f();
    } catch (e) {
      setStep({ kind: 'error', message: plainMessage(e) });
    }
  };

  const buy = run('Opening the checkout…', async () => {
    const result = await store!.buy();
    if (result === 'cancelled') return setStep({ kind: 'idle' });
    await confirm();
  });
  const restore = run('Restoring…', async () => {
    await store!.restore!();
    if (!(await confirm()))
      setStep({
        kind: 'error',
        message: premiumTest ? 'Test store: nothing to restore.' : 'No Premium purchase found to restore.',
      });
  });

  const lines = describePremium(premium.items);
  const busy = step.kind === 'busy' || step.kind === 'confirming';

  return (
    <Drawer open={open} onOpenChange={onOpenChange} showSwipeHandle>
      <DrawerContent className="rounded-t-3xl border-x-0 border-t border-b-0 border-white/12 bg-[rgba(10,13,20,0.96)] backdrop-blur-[16px]">
        <div className="flex flex-col gap-4 overflow-y-auto px-5 pt-2 pb-[calc(24px+env(safe-area-inset-bottom))]">
          <div className="flex items-center gap-3">
            <span
              className="flex size-12 flex-none items-center justify-center rounded-2xl bg-[linear-gradient(135deg,#f6d365,#fda085)] text-2xl"
              aria-hidden="true"
            >
              ✦
            </span>
            <span className="flex min-w-0 flex-col">
              <DrawerTitle className="text-[20px] font-extrabold tracking-[-0.01em]">endou Premium</DrawerTitle>
              <small className="text-[13px] text-soft">
                {premium.active ? 'Unlocked on this account' : 'One purchase, every device you sign in on'}
              </small>
            </span>
          </div>

          {lines.length > 0 && (
            <ul className="m-0 flex list-none flex-col gap-2 rounded-2xl border border-line bg-[#0f1520] p-3.5 text-[15px]">
              {lines.map((l) => (
                <li key={l} className="flex items-center gap-2.5">
                  <span className="text-[#f6d365]" aria-hidden="true">
                    ✓
                  </span>
                  {l}
                </li>
              ))}
            </ul>
          )}
          <p className="m-0 text-[13px] leading-snug text-soft">
            Premium is extra looks for your stories. Your activities, your Strava data and the basic story stay free.
          </p>

          {premium.active ? (
            <p className="m-0 rounded-xl bg-[rgba(52,211,153,0.12)] px-3.5 py-3 text-[15px] font-semibold text-emerald-300">
              Premium is unlocked. Thank you!
            </p>
          ) : !signedIn ? (
            <a
              href="/auth/sign-in"
              className="flex h-12 items-center justify-center rounded-2xl bg-white text-[15px] font-semibold text-black no-underline"
            >
              Sign in to get Premium
            </a>
          ) : (
            <>
              <button
                type="button"
                className="h-12 rounded-2xl bg-[linear-gradient(135deg,#f6d365,#fda085)] text-[16px] font-bold text-[#1d1206] disabled:opacity-60"
                disabled={busy || !offer}
                onClick={buy}
              >
                {step.kind === 'busy'
                  ? step.label
                  : step.kind === 'confirming'
                    ? 'Unlocking…'
                    : offer
                      ? `Unlock Premium · ${offer.price}`
                      : store === null || offer === null
                        ? 'Not on sale yet'
                        : 'Loading…'}
              </button>
              {store?.restore && (
                <button
                  type="button"
                  className="h-11 rounded-2xl bg-white/8 text-[15px] font-semibold disabled:opacity-60"
                  disabled={busy}
                  onClick={restore}
                >
                  Restore Purchases
                </button>
              )}
              {step.kind === 'confirming' && (
                <p className="m-0 text-center text-[13px] text-soft" role="status">
                  {step.seen ? 'Purchase confirmed by the store. Unlocking…' : 'Checking your purchase…'}
                </p>
              )}
              {step.kind === 'error' && (
                <p className="m-0 text-center text-[13px] text-rose-300" role="alert">
                  {step.message}
                </p>
              )}
              <p className="m-0 text-center text-xs text-soft">
                {store?.kind === 'app_store'
                  ? 'Paid through your Apple Account.'
                  : store?.kind === 'play_store'
                    ? 'Paid through Google Play.'
                    : store?.kind === 'web'
                      ? 'Sold by Paddle, our reseller, who handles payment and tax.'
                      : null}
                {premiumTest && ' Test store: nothing is charged.'}
              </p>
            </>
          )}

          {/* The website links the pricing and refund terms. The apps don't: those pages speak of buying on the web. */}
          {!native && (
            <p className="m-0 text-center text-xs text-soft">
              <a className="text-foreground" href="/terms#pricing">
                Pricing
              </a>{' '}
              ·{' '}
              <a className="text-foreground" href="/terms#refunds">
                Refunds
              </a>{' '}
              ·{' '}
              <a className="text-foreground" href="/privacy">
                Privacy
              </a>
            </p>
          )}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
