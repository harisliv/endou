import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import tailwindcss from '@tailwindcss/vite';
import viteReact from '@vitejs/plugin-react';
import { nitro } from 'nitro/vite';
import { defineConfig } from 'vite-plus';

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
      ],
});
