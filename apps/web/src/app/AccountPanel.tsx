// The account panel behind the avatar at the top right: the endou account, the Strava connection,
// what a browser's own bar would do for an installed app (reload, install), and the legal and contact links.

import { useState, type ReactNode } from 'react';
import { Dialog, DialogPortal, DialogTitle } from '@/components/ui/dialog';
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import { Icon, type IconName } from './icons';
import { install, isIOS, useInstall } from './pwa';

/** Initials for the avatar; we don't request the athlete's photo. */
export function initials(name: string): string {
  const letters = name
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0]);
  return (letters.length > 1 ? letters[0] + letters[1] : (letters[0] ?? '?')).toUpperCase();
}

export type AccountActions = {
  onSignOut?: () => void;
  /** Revokes the Strava tokens and forgets the connection; the account stays. */
  onDisconnect?: () => Promise<void>;
  onDeleteAccount?: () => Promise<void>;
  /** Connect Strava again with another athlete, replacing this one (the user confirms first). */
  onReplaceStrava?: () => void;
};

export function AccountPanel({
  open,
  onOpenChange,
  account,
  strava,
  actions,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The signed-in endou account, or null when signed out. */
  account: { name: string; email: string } | null;
  /** The connected Strava athlete, or null. */
  strava: { name: string } | null;
  actions: AccountActions;
}) {
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const run = (f?: () => Promise<void>) => async () => {
    if (!f) return;
    setBusy(true);
    try {
      await f();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) {
          setConfirmDelete(false);
          setConfirmReplace(false);
        }
      }}
    >
      <DialogPortal>
        {/* The top bar stays live above the scrim, so the avatar closes the panel too. */}
        <DialogPrimitive.Backdrop className="fixed inset-x-0 top-[calc(60px+env(safe-area-inset-top))] bottom-0 z-40 bg-[rgba(4,6,10,0.6)] data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0" />
        <DialogPrimitive.Popup className="fixed inset-x-3 top-[calc(62px+env(safe-area-inset-top))] z-50 flex max-h-[calc(100%-78px-env(safe-area-inset-top)-env(safe-area-inset-bottom))] flex-col gap-3.5 overflow-y-auto rounded-[20px] border border-white/10 bg-[rgba(19,26,38,0.97)] px-4 pt-[18px] pb-3.5 shadow-[0_24px_60px_rgba(0,0,0,0.5)] outline-none data-open:animate-in data-open:fade-in-0 data-open:slide-in-from-top-2 data-closed:animate-out data-closed:fade-out-0">
          <DialogTitle className="sr-only">Account</DialogTitle>
          {account ? (
            <Head name={account.name || account.email} sub={account.email} />
          ) : (
            <Head name="Not signed in" sub="Sign in from the start screen to use your activities." />
          )}

          {account && (
            <section className="flex flex-col gap-2">
              {strava ? (
                <>
                  <p className="m-0 flex items-center gap-1.5 text-[13px] text-[#a3aec0]">
                    <i className="size-2 rounded-full bg-strava" aria-hidden="true" /> Strava: {strava.name}
                  </p>
                  {/* Strava API Policy 2.4: a clear way back to the athlete's Strava account. */}
                  <Links label="Strava">
                    <Row href="https://www.strava.com/dashboard" label="Open Strava" icon="out" external />
                    <Row
                      href="https://www.strava.com/settings/apps"
                      label="Manage access on Strava"
                      icon="out"
                      external
                    />
                  </Links>
                </>
              ) : (
                <p className="m-0 text-[13px] text-[#a3aec0]">Strava is not connected.</p>
              )}
            </section>
          )}

          <AppControls />

          <Links label="About endou">
            <Row href="/privacy" label="Privacy" icon="next" />
            <Row href="/terms" label="Terms" icon="next" />
            <Row href="mailto:harislivieratos@gmail.com" label="Contact & support" icon="next" />
          </Links>

          {account && strava && actions.onDisconnect && (
            <>
              <button
                type="button"
                className="h-[46px] rounded-xl border border-hr/50 font-semibold text-rose-300"
                disabled={busy}
                onClick={run(actions.onDisconnect)}
              >
                Disconnect Strava
              </button>
              <p className="-mt-1 mb-0 text-center text-xs leading-snug text-muted-foreground">
                Revokes endou&apos;s access and deletes the Strava connection. Your endou account stays.
              </p>
              {actions.onReplaceStrava &&
                (confirmReplace ? (
                  <div className="flex flex-col gap-2 rounded-xl border border-line p-3">
                    <p className="m-0 text-[13px]">
                      Replace {strava.name} with another Strava account? endou&apos;s access to {strava.name} is revoked
                      once the new one is connected.
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        className="h-10 flex-1 rounded-lg bg-swim font-semibold text-primary-foreground"
                        onClick={actions.onReplaceStrava}
                      >
                        Continue to Strava
                      </button>
                      <button
                        type="button"
                        className="h-10 rounded-lg bg-white/8 px-4"
                        onClick={() => setConfirmReplace(false)}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="text-[13px] text-muted-foreground underline"
                    onClick={() => setConfirmReplace(true)}
                  >
                    Connect a different Strava account
                  </button>
                ))}
            </>
          )}
          {account && actions.onSignOut && (
            <button
              type="button"
              className="h-[46px] rounded-xl bg-white/8 font-semibold"
              disabled={busy}
              onClick={actions.onSignOut}
            >
              Sign out
            </button>
          )}
          {account &&
            actions.onDeleteAccount &&
            (confirmDelete ? (
              <div className="flex flex-col gap-2 rounded-xl border border-hr/50 p-3">
                <p className="m-0 text-[13px]">
                  Delete your endou account? This revokes Strava access and deletes your account, connection and
                  preferences. It can&apos;t be undone.
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="h-10 flex-1 rounded-lg bg-hr font-semibold text-white"
                    disabled={busy}
                    onClick={run(actions.onDeleteAccount)}
                  >
                    Delete account
                  </button>
                  <button
                    type="button"
                    className="h-10 rounded-lg bg-white/8 px-4"
                    onClick={() => setConfirmDelete(false)}
                  >
                    Keep it
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                className="text-[13px] text-muted-foreground underline"
                onClick={() => setConfirmDelete(true)}
              >
                Delete account
              </button>
            ))}
          {strava && <p className="m-0 text-center text-[11px] text-soft">Powered by Strava</p>}
        </DialogPrimitive.Popup>
      </DialogPortal>
    </Dialog>
  );
}

function Head({ name, sub }: { name: string; sub: string }) {
  return (
    <div className="flex items-center gap-3">
      <span
        className="flex size-[52px] flex-none items-center justify-center rounded-full bg-[#2a3446] text-lg font-bold"
        aria-hidden="true"
      >
        {initials(name)}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <b className="truncate text-[17px]">{name}</b>
        <small className="text-[13px] text-[#a3aec0]">{sub}</small>
      </span>
    </div>
  );
}

function AppControls() {
  const installing = useInstall();
  const [showHow, setShowHow] = useState(false);
  return (
    <Links label="App">
      <Action label="Reload app" icon="refresh" onClick={() => location.reload()} />
      {installing && (
        <Action
          label="Add to Home Screen"
          icon="plus"
          expanded={installing === 'by-hand' ? showHow : undefined}
          onClick={() => (installing === 'ask' ? void install() : setShowHow((s) => !s))}
        />
      )}
      {installing === 'by-hand' && showHow && (
        <p className="m-0 px-3.5 py-3 text-[13px] leading-snug text-soft">
          {isIOS
            ? 'Open your browser’s Share menu (on newer iPhones it is under •••) and tap Add to Home Screen.'
            : 'Open your browser’s menu and tap Install or Add to Home screen.'}{' '}
          endou then opens full screen, like any other app.
        </p>
      )}
    </Links>
  );
}

function Action({
  label,
  icon,
  expanded,
  onClick,
}: {
  label: string;
  icon: IconName;
  expanded?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="flex h-[50px] items-center justify-between px-3.5 text-left"
      aria-expanded={expanded}
      onClick={onClick}
    >
      {label}
      <Icon name={icon} className="size-4 text-muted-foreground" />
    </button>
  );
}

function Links({ label, children }: { label: string; children: ReactNode }) {
  return (
    <nav
      className="flex flex-col rounded-[14px] border border-line bg-[#0f1520] [&>*+*]:border-t [&>*+*]:border-line"
      aria-label={label}
    >
      {children}
    </nav>
  );
}

function Row({ href, label, icon, external }: { href: string; label: string; icon: IconName; external?: boolean }) {
  return (
    <a
      href={href}
      className="flex h-[50px] items-center justify-between px-3.5 text-foreground no-underline"
      {...(external ? { target: '_blank', rel: 'noreferrer' } : {})}
    >
      {label}
      <Icon name={icon} className="size-4 text-muted-foreground" />
    </a>
  );
}
