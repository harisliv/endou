import { defineConfig } from 'vite';

export default defineConfig({
  // The fixture and the shared plain-TypeScript helpers live above this folder.
  server: { port: 5301, strictPort: true, fs: { allow: ['../../..'] } },
  preview: { port: 5301, strictPort: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 2000 },
});
