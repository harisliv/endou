import { defineConfig } from 'vite';

export default defineConfig({
  // The fixture and the shared core helpers live outside this folder.
  server: { port: 5302, strictPort: true, fs: { allow: ['..', '../../..'] } },
  preview: { port: 5302, strictPort: true },
  build: { target: 'es2023', chunkSizeWarningLimit: 4000 },
});
