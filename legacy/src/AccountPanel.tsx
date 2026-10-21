// The account panel behind the avatar at the top right: the Strava connection, Disconnect,
// and the legal and contact links that used to sit in the page footer.

import { useEffect, useState } from 'react';
import { disconnect } from './strava/api';
import type { StravaMe } from './strava/types';

/** Initials for the avatar; we don't request the athlete's photo. */
export function initials(name: string): string {
  const letters = name
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0]);
  return (letters.length > 1 ? letters[0] + letters[1] : (letters[0] ?? '?')).toUpperCase();
}

const OUT = 'M8 16L16 8M9 8h7v7';
const NEXT = 'M9 5l7 7-7 7';

function Row({ href, label, icon, external }: { href: string; label: string; icon: string; external?: boolean }) {
  return (
    <a href={href} {...(external ? { target: '_blank', rel: 'noreferrer' } : {})}>
      {label}
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
        <path d={icon} />
      </svg>
    </a>
  );
}

export function AccountPanel({ me, onClose, onDisconnected }: { me: StravaMe | null; onClose: () => void; onDisconnected: (notice: string) => void }) {
  const [busy, setBusy] = useState(false);
  const connected = me?.configured && me.connected ? me : null;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const onDisconnect = async () => {
    setBusy(true);
    try {
      await disconnect();
      // Strava API Policy 2.5: confirm the deletion to the athlete in writing.
      onDisconnected('Disconnected. Your Strava access is revoked and endou keeps no Strava data about you.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button type="button" className="account-scrim" aria-label="Close account" onClick={onClose} />
      <section className="account" role="dialog" aria-label="Account">
        {connected ? (
          <>
            <div className="account-head">
              <span className="avatar big" aria-hidden="true">
                {initials(connected.name)}
              </span>
              <span>
                <b>{connected.name}</b>
                <small>
                  <i aria-hidden="true" /> Connected with Strava
                </small>
              </span>
            </div>
            {/* Strava API Policy 2.4: a clear way back to the athlete's Strava account. */}
            <nav className="account-links" aria-label="Strava">
              <Row href="https://www.strava.com/dashboard" label="Open Strava" icon={OUT} external />
              <Row href="https://www.strava.com/settings/apps" label="Manage access on Strava" icon={OUT} external />
            </nav>
          </>
        ) : (
          <div className="account-head">
            <span>
              <b>Not connected</b>
              <small>Connect Strava from the start screen to pick your activities.</small>
            </span>
          </div>
        )}
        <nav className="account-links" aria-label="About endou">
          <Row href="/privacy.html" label="Privacy" icon={NEXT} />
          <Row href="/terms.html" label="Terms" icon={NEXT} />
          <Row href="mailto:harislivieratos@gmail.com" label="Contact & support" icon={NEXT} />
        </nav>
        {connected && (
          <>
            <button type="button" className="disconnect" disabled={busy} onClick={onDisconnect}>
              Disconnect Strava
            </button>
            <p className="account-note">Revokes endou's access. endou keeps no Strava data about you.</p>
            <p className="powered">Powered by Strava</p>
          </>
        )}
      </section>
    </>
  );
}
