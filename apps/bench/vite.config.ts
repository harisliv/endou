import viteReact from '@vitejs/plugin-react';
import { defineConfig } from 'vite-plus';

// Static files with relative URLs, so the same build runs from http://localhost, from capacitor://localhost
// inside the iOS shell and from https://localhost inside the Android shell.
export default defineConfig({
  base: './',
  server: { port: 5199 },
  plugins: [viteReact()],
  build: { target: 'es2022', manifest: true, sourcemap: false, chunkSizeWarningLimit: 4000 },
});
