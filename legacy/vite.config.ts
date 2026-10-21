import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { handleStrava } from './server/strava.js';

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
  plugins: [react(), devStravaApi()],
});
