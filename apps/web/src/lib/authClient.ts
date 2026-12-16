// One sign-in interface for the website (authkit-js) and the apps (our Capacitor plugin, native/appAuth.ts).

import type { User } from '@workos-inc/authkit-js';
import { signInUrl, type AuthKit } from './authkit';
import type { AppAuth } from './native/appAuth';
import { webOrigin } from './site';

export type { User };

export interface AuthClient {
  getUser(): User | null;
  getAccessToken(options?: { forceRefresh?: boolean }): Promise<string>;
  /** Website: leaves for AuthKit and comes back to /auth/callback. Apps: the system sheet; resolves signed in. */
  signIn(provider: string | null): Promise<void>;
  /** Website: ends the WorkOS session and returns to the start screen. Apps: forgets the session on the device. */
  signOut(): void | Promise<void>;
}

export const webClient = (kit: AuthKit): AuthClient => ({
  getUser: () => kit.getUser(),
  getAccessToken: (options) => kit.getAccessToken(options),
  signIn: async (provider) => location.replace(await signInUrl(kit, provider)),
  signOut: () => kit.signOut({ returnTo: webOrigin() + '/' }),
});

export const appClient = (auth: AppAuth): AuthClient => ({
  getUser: () => auth.getUser(),
  getAccessToken: (options) => auth.getAccessToken(options),
  signIn: async (provider) => void (await auth.signIn(provider)),
  signOut: () => auth.signOut(),
});
