// The native half of sign-in in the iOS and Android apps (apps/mobile): two primitives and nothing else.
//   iOS:     apps/mobile/ios/App/App/EndouAuthPlugin.swift (ASWebAuthenticationSession, Keychain)
//   Android: apps/mobile/android/app/src/main/java/app/endou/EndouAuthPlugin.java (Custom Tabs, Android Keystore)
// The OAuth logic itself (PKCE, token exchange, refresh) is TypeScript in appAuth.ts, so both apps share it
// and it is tested without a device.

import { Capacitor, CapacitorHttp, registerPlugin } from '@capacitor/core';

export type AuthSessionOptions = {
  /** The page to open in the system sheet (ASWebAuthenticationSession / Custom Tabs), never in the web view. */
  url: string;
  /** The sheet closes on the first navigation to this custom scheme (endou://…). */
  callbackScheme?: string;
  /** Or on an https universal link / App Link to this host and path. */
  httpsHost?: string;
  httpsPath?: string;
  /** iOS: no cookies shared with Safari, and no "wants to use … to sign in" alert. Default true. */
  ephemeral?: boolean;
};

export interface EndouNative {
  /** Resolves with the callback URL; rejects with code CANCELLED when the athlete closes the sheet. */
  openAuthSession(options: AuthSessionOptions): Promise<{ url: string }>;
  /** Keychain (iOS, this device only) / Android Keystore-encrypted preferences. */
  getSecret(options: { key: string }): Promise<{ value: string | null }>;
  setSecret(options: { key: string; value: string }): Promise<void>;
  removeSecret(options: { key: string }): Promise<void>;
}

export const EndouAuth = registerPlugin<EndouNative>('EndouAuth');

/** True inside the iOS or Android app, false on the website. */
export const isNativeApp = () => Capacitor.isNativePlatform();

export type Http = (url: string, body: Record<string, string>) => Promise<{ status: number; data: unknown }>;

/**
 * POST JSON through the app's native HTTP stack: the web view's origin (capacitor://localhost,
 * https://localhost) would otherwise need to be an allowed CORS origin at WorkOS.
 */
export const nativePost: Http = async (url, body) => {
  const res = await CapacitorHttp.post({
    url,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    data: body,
    responseType: 'json',
  });
  return { status: res.status, data: res.data as unknown };
};
