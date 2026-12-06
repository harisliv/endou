import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

const repo = resolve(import.meta.dirname, '../../..');

export default defineConfig({
  plugins: [react()],
  server: { port: 5303, strictPort: true, fs: { allow: [repo] } },
  preview: { port: 5303, strictPort: true },
  build: {
    chunkSizeWarningLimit: 3000,
    rolldownOptions: { input: { app: resolve(import.meta.dirname, 'index.html'), probe: resolve(import.meta.dirname, 'probe.html') } },
  },
});
