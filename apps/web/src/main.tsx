import { RouterProvider } from '@tanstack/react-router';
import { ConvexProviderWithAuth, ConvexReactClient } from 'convex/react';
import { createRoot } from 'react-dom/client';
import { AuthProvider, useConvexSession } from './app/auth';
import { router } from './router';

const convex = new ConvexReactClient(import.meta.env.VITE_CONVEX_URL);

createRoot(document.getElementById('root')!).render(
  <AuthProvider>
    <ConvexProviderWithAuth client={convex} useAuth={useConvexSession}>
      <RouterProvider router={router} />
    </ConvexProviderWithAuth>
  </AuthProvider>,
);
