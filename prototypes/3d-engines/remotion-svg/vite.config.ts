import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // The fixture and the plain-TypeScript helpers live outside this folder.
  server: { port: 5305, strictPort: true, fs: { allow: ['../../..'] } },
  preview: { port: 5305 },
  build: { assetsInlineLimit: 0, chunkSizeWarningLimit: 2000 },
});
