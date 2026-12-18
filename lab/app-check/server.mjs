// Serves a static build and collects what its page reports. No dependencies, so it runs on any CI machine.
//
//   node lab/app-check/server.mjs --root apps/web/dist --out out [--port 8799] [--spa]
//
//   --spa                serve the web app the way vercel.json does: a path that is no file (and not under
//                        /assets) gets index.html, so client routes load on a plain static server.
//
//   POST /report         one JSON message from the bench (or forwarded by a native shell). Frames are
//                        written as PNG files under <out>/frames/<label>/, everything else is appended
//                        to <out>/results.jsonl with the time it arrived.
//   POST /upload?name=   a file (the exported MP4), kept under <out>/videos/.
import { createServer } from 'node:http';
import { appendFileSync, createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const ROOT = resolve(arg('root', 'apps/web/dist'));
const OUT = resolve(arg('out', 'out'));
const PORT = Number(arg('port', 8799));
const SPA = process.argv.includes('--spa');
mkdirSync(join(OUT, 'frames'), { recursive: true });
mkdirSync(join(OUT, 'videos'), { recursive: true });

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.png': 'image/png',
  '.mp4': 'video/mp4',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
};
// No extension, but iOS only reads it as JSON (vercel.json sets the same header).
const typeOf = (file) =>
  TYPES[extname(file)] ??
  (file.endsWith('apple-app-site-association') ? 'application/json' : 'application/octet-stream');
const safe = (s) =>
  String(s)
    .replace(/[^\w.-]+/g, '_')
    .slice(0, 120);

function body(req) {
  return new Promise((ok, fail) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => ok(Buffer.concat(chunks)));
    req.on('error', fail);
  });
}

export function record(raw) {
  const msg = JSON.parse(raw);
  if (msg.id === 'frame' && typeof msg.png === 'string') {
    const dir = join(OUT, 'frames', safe(msg.label ?? 'unknown'));
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, `${safe(msg.engine)}-${safe(msg.kind)}-${String(msg.frame).padStart(3, '0')}.png`),
      Buffer.from(msg.png.split(',')[1] ?? '', 'base64'),
    );
    delete msg.png;
  }
  appendFileSync(join(OUT, 'results.jsonl'), JSON.stringify({ t: Date.now(), ...msg }) + '\n');
  if (msg.id !== 'frame' && msg.id !== 'phase')
    console.log(
      `[${msg.label}] ${msg.id} ${msg.engine ?? ''} ${msg.test ?? ''} ${msg.ok === undefined ? '' : msg.ok ? 'ok' : `FAILED ${msg.error ?? msg.reason ?? ''}`}`,
    );
}

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'OPTIONS') return res.writeHead(204, { 'Access-Control-Allow-Headers': '*' }).end();
    if (req.method === 'POST' && url.pathname.endsWith('/report')) {
      record((await body(req)).toString('utf8'));
      return res.writeHead(204).end();
    }
    if (req.method === 'POST' && url.pathname.endsWith('/upload')) {
      writeFileSync(join(OUT, 'videos', safe(url.searchParams.get('name') ?? 'upload.bin')), await body(req));
      return res.writeHead(204).end();
    }
    let file = normalize(join(ROOT, decodeURIComponent(url.pathname)));
    if (!file.startsWith(ROOT)) return res.writeHead(403).end();
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (SPA && !existsSync(file) && !url.pathname.startsWith('/assets/')) file = join(ROOT, 'index.html');
    if (!existsSync(file)) return res.writeHead(404).end('not found');
    res.writeHead(200, {
      'Content-Type': typeOf(file),
      'Content-Length': statSync(file).size,
    });
    createReadStream(file).pipe(res);
  } catch (e) {
    res.writeHead(500).end(String(e));
  }
}).listen(PORT, '0.0.0.0', () => console.log(`serving on http://localhost:${PORT} (${ROOT}) → ${OUT}`));
