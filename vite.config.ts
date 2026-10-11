import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import { handleStrava } from './server/strava.js';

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

// Dev only: runs the /api/strava handlers that Vercel serves from api/ in production.
// Reads STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET and SESSION_SECRET from .env.local.
function devStravaApi(): Plugin {
  return {
    name: 'dev-strava-api',
    apply: 'serve',
    configureServer(server) {
      const env = loadEnv(server.config.mode, server.config.root, '');
      server.middlewares.use('/api/strava', async (req, res, next) => {
        try {
          const url = `http://${req.headers.host}${req.originalUrl ?? req.url}`;
          const headers = new Headers();
          for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
          const chunks: Buffer[] = [];
          if (req.method !== 'GET' && req.method !== 'HEAD') for await (const c of req) chunks.push(c as Buffer);
          const body = chunks.length ? Buffer.concat(chunks) : undefined;
          const response = await handleStrava(new Request(url, { method: req.method, headers, body }), env);
          res.statusCode = response.status;
          response.headers.forEach((v, k) => k !== 'set-cookie' && res.setHeader(k, v));
          const cookies = response.headers.getSetCookie();
          if (cookies.length) res.setHeader('set-cookie', cookies);
          res.end(Buffer.from(await response.arrayBuffer()));
        } catch (e) {
          next(e);
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), devSamples(), devStravaApi()],
});
