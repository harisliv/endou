import { createRouter } from '@tanstack/react-router';
import { AuthKitProvider, useAccessToken, useAuth } from '@workos/authkit-tanstack-react-start/client';
import { ConvexProviderWithAuth, ConvexReactClient } from 'convex/react';
import { useCallback, useMemo } from 'react';
import { Crash } from './app/Crash';
import { routeTree } from './routeTree.gen';

export function getRouter() {
  const convex = new ConvexReactClient(import.meta.env.VITE_CONVEX_URL);

  const router = createRouter({
    routeTree,
    scrollRestoration: true,
    defaultErrorComponent: Crash,
    context: { convex },
    // AuthKitProvider uses router hooks, so it has to render inside the router.
    InnerWrap: ({ children }) => (
      <AuthKitProvider>
        <ConvexProviderWithAuth client={convex} useAuth={useAuthFromWorkOS}>
          {children}
        </ConvexProviderWithAuth>
      </AuthKitProvider>
    ),
  });
  return router;
}

function useAuthFromWorkOS() {
  const { loading, user } = useAuth();
  const { getAccessToken, refresh } = useAccessToken();

  const fetchAccessToken = useCallback(
    async ({ forceRefreshToken }: { forceRefreshToken: boolean }) => {
      if (!user) return null;
      if (forceRefreshToken) return (await refresh()) ?? null;
      return (await getAccessToken()) ?? null;
    },
    [user, refresh, getAccessToken],
  );

  return useMemo(
    () => ({ isLoading: loading, isAuthenticated: !!user, fetchAccessToken }),
    [loading, user, fetchAccessToken],
  );
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
