import { defineConfig } from 'vite';

export default defineConfig({
  // The shared fixture and packages/core sit outside this folder.
  server: { port: 5304, strictPort: true, fs: { allow: ['..', '../../../packages/core'] } },
  preview: { port: 5304, strictPort: true },
});
