import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';

// Dev only: serves ./samples/*.fit so the app can offer "load sample" buttons.
// Never part of a production build, so personal FIT files are not published.
function devSamples(): Plugin {
  const dir = path.resolve(import.meta.dirname, 'samples');
  return {
    name: 'dev-samples',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__samples', (req, res) => {
        const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.fit')) : [];
        const name = decodeURIComponent((req.url ?? '/').slice(1));
        if (!name) {
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify(files));
          return;
        }
        if (!files.includes(name)) {
          res.statusCode = 404;
          res.end();
          return;
        }
        res.setHeader('content-type', 'application/octet-stream');
        fs.createReadStream(path.join(dir, name)).pipe(res);
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), devSamples()],
});
