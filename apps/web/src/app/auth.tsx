import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { appClient, webClient, type AuthClient, type User } from '../lib/authClient';
import { convexToken, createWebAuth } from '../lib/authkit';
import { isNativeApp } from '../lib/native/plugin';

const allowDemo = import.meta.env.DEV || import.meta.env.VITE_VERCEL_ENV === 'preview';
export const demo = allowDemo && location.pathname === '/' && new URLSearchParams(location.search).has('demo');

type Auth = { client: AuthClient | null; user: User | null; isLoading: boolean };
const signedOut: Auth = { client: null, user: null, isLoading: false };
const AuthContext = createContext<Auth>(signedOut);

/** The website signs in with authkit-js; the apps with our plugin in the system sheet (lib/native). */
async function createClient(clientId: string, onChange: () => void): Promise<AuthClient> {
  if (!isNativeApp()) return webClient(await createWebAuth(clientId, onChange));
  const { createNativeAuth } = await import('../lib/native/app');
  const auth = createNativeAuth(clientId, onChange);
  await auth.init();
  return appClient(auth);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  // Even a signed-in athlete's demo must never query or write their real data.
  const clientId = demo ? '' : import.meta.env.WORKOS_CLIENT_ID;
  const [auth, setAuth] = useState<Auth>({ ...signedOut, isLoading: !!clientId });
  useEffect(() => {
    if (!clientId) return;
    const updateUser = () => setAuth((prev) => ({ ...prev, user: prev.client?.getUser() ?? null }));
    void createClient(clientId, updateUser).then(
      (client) => setAuth({ client, user: client.getUser(), isLoading: false }),
      () => setAuth(signedOut),
    );
  }, [clientId]);
  return <AuthContext.Provider value={auth}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

export function useConvexSession() {
  const { client, user, isLoading } = useAuth();
  const authenticated = user ? client : null;
  // Token rotation must not re-register setAuth and restart all the subscriptions.
  const fetchAccessToken = useCallback(
    ({ forceRefreshToken }: { forceRefreshToken: boolean }) => convexToken(authenticated, forceRefreshToken),
    [authenticated],
  );
  return { isLoading, isAuthenticated: !!authenticated, fetchAccessToken };
}
