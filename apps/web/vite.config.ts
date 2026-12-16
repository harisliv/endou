import { tanstackRouter } from '@tanstack/router-plugin/vite';
import tailwindcss from '@tailwindcss/vite';
import viteReact from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite-plus';
import { legalPages } from './legalPages';

// Vercel's build tells us which environment it is building for; the app reads it to allow ?demo on preview links.
process.env.VITE_VERCEL_ENV ??= process.env.VERCEL_ENV ?? '';

export default defineConfig(({ mode }) => {
  // Convex provisions this public id. Never expose the other WORKOS_* variables.
  const { WORKOS_CLIENT_ID } = loadEnv(mode, process.cwd(), 'WORKOS_CLIENT_ID');
  return {
    define: { 'import.meta.env.WORKOS_CLIENT_ID': JSON.stringify(WORKOS_CLIENT_ID ?? '') },
    base: './',
    server: { port: 3000 },
    resolve: { tsconfigPaths: true },
    plugins: process.env.VITEST
      ? []
      : [tanstackRouter({ autoCodeSplitting: true }), viteReact(), tailwindcss(), legalPages()],
  };
});
