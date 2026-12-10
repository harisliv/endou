import { defineConfig } from 'vite-plus';

// Static files with relative URLs, served by lab/matrix/server.mjs. lab/matrix/stills.sh builds each run into
// its own --outDir, so several designers can build and render at the same time.
export default defineConfig({
  base: './',
  server: { port: 5198 },
  build: { target: 'es2022', sourcemap: false, chunkSizeWarningLimit: 4000 },
});
