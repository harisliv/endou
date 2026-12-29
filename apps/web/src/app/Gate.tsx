// What the browse layer shows before there are activities to pick: the start screen (signed out) and
// the Connect Strava step (signed in, no Strava yet). The sample story keeps playing behind both.

import type { ReactNode } from 'react';

function Card({ children }: { children: ReactNode }) {
  return (
    <div className="glass-strong mt-auto flex flex-col gap-3.5 rounded-3xl px-5 pt-[22px] pb-[18px]">{children}</div>
  );
}

const choice =
  'flex h-12 items-center justify-center gap-2 rounded-2xl text-[15px] font-semibold no-underline transition-transform active:scale-[0.98]';

export function StartScreen() {
  return (
    <Card>
      <h1 className="m-0 text-[25px] leading-tight tracking-[-0.01em]">
        Your runs, rides and swims as a 30-second story.
      </h1>
      <p className="m-0 text-muted-foreground">
        Sign in, connect Strava, tap an activity, share it to Instagram. Join a swim, ride and run into one race story.
      </p>
      <div className="flex flex-col gap-2">
        <a className={`${choice} bg-white text-black`} href="/auth/sign-in?provider=apple">
          <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true" fill="currentColor">
            <path d="M16.37 12.53c-.02-2.2 1.8-3.26 1.88-3.31-1.03-1.5-2.62-1.7-3.18-1.73-1.35-.14-2.64.8-3.33.8-.69 0-1.75-.78-2.88-.76-1.48.02-2.85.86-3.61 2.19-1.54 2.67-.39 6.62 1.11 8.79.73 1.06 1.6 2.25 2.75 2.2 1.1-.04 1.52-.71 2.85-.71 1.33 0 1.71.71 2.88.69 1.19-.02 1.94-1.08 2.67-2.14.84-1.23 1.19-2.42 1.21-2.48-.03-.01-2.32-.89-2.35-3.54zM14.18 6.08c.61-.74 1.02-1.76.91-2.78-.88.04-1.94.59-2.57 1.32-.56.65-1.06 1.69-.93 2.69.98.08 1.98-.5 2.59-1.23z" />
          </svg>
          Continue with Apple
        </a>
        <a className={`${choice} glass text-white`} href="/auth/sign-in?provider=google">
          <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M22.6 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.94a5.08 5.08 0 0 1-2.2 3.33v2.77h3.57c2.08-1.92 3.29-4.74 3.29-8.11z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z"
            />
            <path fill="#FBBC05" d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.18a11 11 0 0 0 0 9.88l3.66-2.84z" />
            <path
              fill="#EA4335"
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15A10.97 10.97 0 0 0 12 1 11 11 0 0 0 2.18 7.06l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38z"
            />
          </svg>
          Continue with Google
        </a>
        <a className={`${choice} text-soft underline-offset-4 hover:underline`} href="/auth/sign-in">
          Continue with email or passkey
        </a>
      </div>
      <p className="m-0 text-xs leading-normal text-soft">
        By continuing you agree to the{' '}
        <a className="text-foreground" href="/terms">
          terms
        </a>{' '}
        and the{' '}
        <a className="text-foreground" href="/privacy">
          privacy policy
        </a>
        .
      </p>
    </Card>
  );
}

export function ConnectStrava({ notice }: { notice: ReactNode }) {
  return (
    <Card>
      <h1 className="m-0 text-[25px] leading-tight tracking-[-0.01em]">Connect Strava to pick your activities.</h1>
      {/* Official button artwork from Strava's brand guidelines; it must lead to their OAuth page. */}
      <a className="self-start leading-none" href="/auth/strava/start">
        <img
          src="/brand/btn_strava_connect_with_orange.svg"
          alt="Connect with Strava"
          width={237}
          height={48}
          className="block h-12 w-auto"
        />
      </a>
      {/* Strava API Policy 2.1: what we collect, how, and how to withdraw or delete, before connecting. */}
      <p className="m-0 text-xs leading-normal text-soft">
        Connecting lets endou read your activity list and, for the activities you pick, the time, distance, GPS track,
        speed, heart rate, power and laps (and its cover photo if you open Photos), plus your name and the recording
        device. If you open Progress, it reads the simplified routes and distances of up to three months at a time.
        Activities are fetched from Strava only when you use them, used only to build your video or image on your
        device, and never stored by us; we keep your Strava athlete id, name and access tokens so you stay connected.
        Privacy zones and &quot;Only You&quot; activities are never fetched. You can withdraw any time with Disconnect
        in the account menu (top right) or under{' '}
        <a className="text-foreground" href="https://www.strava.com/settings/apps" target="_blank" rel="noreferrer">
          My Apps on Strava
        </a>
        ; to ask for deletion or a copy of your data, email{' '}
        <a className="text-foreground" href="mailto:harislivieratos@gmail.com">
          harislivieratos@gmail.com
        </a>{' '}
        and we confirm in writing. See the{' '}
        <a className="text-foreground" href="/privacy">
          privacy policy
        </a>
        .
      </p>
      {notice && <p className="m-0 text-sm text-rose-200">{notice}</p>}
    </Card>
  );
}
