import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import tailwindcss from '@tailwindcss/vite';
import viteReact from '@vitejs/plugin-react';
import { nitro } from 'nitro/vite';
import { defineConfig } from 'vite-plus';

// Vercel's build tells us which environment it is building for; the app reads it to allow ?demo on preview links.
process.env.VITE_VERCEL_ENV ??= process.env.VERCEL_ENV ?? '';

export default defineConfig({
  server: { port: 3000 },
  resolve: { tsconfigPaths: true },
  // Tests run the Convex functions and plain modules; the app's plugins only get in the way there.
  plugins: process.env.VITEST
    ? []
    : [
        tanstackStart({
          prerender: { enabled: false },
        }),
        nitro({
          // iOS and Android read these two to open our links in the apps, and only accept them as JSON.
          // apple-app-site-association has no extension, so its type can't be guessed. vercel.json repeats
          // this for a build without Nitro.
          routeRules: {
            '/.well-known/apple-app-site-association': { headers: { 'content-type': 'application/json' } },
            '/.well-known/assetlinks.json': { headers: { 'content-type': 'application/json' } },
          },
        }),
        viteReact(),
        tailwindcss(),
      ],
});
