import { RouterProvider } from '@tanstack/react-router';
import { ConvexProviderWithAuth, ConvexReactClient } from 'convex/react';
import { createRoot } from 'react-dom/client';
import { AuthProvider, useConvexSession } from './app/auth';
import { isNativeApp } from './lib/native/plugin';
import { router } from './router';

const convex = new ConvexReactClient(import.meta.env.VITE_CONVEX_URL);

// The apps also open from links (endou://<domain>/…); each starts the app over at its route.
if (isNativeApp())
  void import('./lib/native/app').then(({ listenForAppLinks }) =>
    listenForAppLinks((route) => location.replace(route)),
  );

createRoot(document.getElementById('root')!).render(
  <AuthProvider>
    <ConvexProviderWithAuth client={convex} useAuth={useConvexSession}>
      <RouterProvider router={router} />
    </ConvexProviderWithAuth>
  </AuthProvider>,
);
