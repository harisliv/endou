import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import tailwindcss from '@tailwindcss/vite';
import viteReact from '@vitejs/plugin-react';
import { nitro } from 'nitro/vite';
import { defineConfig } from 'vite-plus';

// Vercel's build tells us which environment it is building for; the app reads it to allow ?demo on preview links.
process.env.VITE_VERCEL_ENV ??= process.env.VERCEL_ENV ?? '';
// Which build this is: compiled into the app and served as /version.txt, so an app left open notices a newer one.
const buildId = (process.env.VITE_BUILD_ID ??= process.env.VERCEL_DEPLOYMENT_ID || String(Date.now()));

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
        nitro(),
        viteReact(),
        tailwindcss(),
        {
          name: 'endou-version',
          applyToEnvironment: (environment) => environment.name === 'client',
          generateBundle() {
            this.emitFile({ type: 'asset', fileName: 'version.txt', source: buildId });
          },
        },
      ],
});
