// Serves the built bench and collects what it reports. No dependencies, so it runs on any CI machine.
//
//   node lab/matrix/server.mjs --root apps/bench/dist --out out [--port 8799] [--spa]
//
//   --spa                serve the web app the way vercel.json does: a path that is no file (and not under
//                        /assets) gets index.html, so client routes load on a plain static server.
//
//   POST /report         one JSON message from the bench (or forwarded by a native shell). Frames are
//                        written as PNG files under <out>/frames/<label>/, everything else is appended
//                        to <out>/results.jsonl with the time it arrived.
//   POST /upload?name=   a file (the exported MP4), kept under <out>/videos/.
//
//   --tiles <dir>        serve map tiles from <dir> (the golden set's lab/matrix/golden/tiles): GET /tiles/planet is
//                        a TileJSON for them and /tiles/<z>/<x>/<y>.pbf one tile (204 for an empty one). The bench
//                        reads them with tilejson=http://localhost:<port>/tiles/planet. A tile not in <dir> is a 404,
//                        which the map treats as empty, so a replay never touches the network.
//   --record-tiles       with --tiles: a tile not in <dir> is fetched from OpenFreeMap and kept there.
import { createServer } from 'node:http';
import { appendFileSync, createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const ROOT = resolve(arg('root', 'apps/bench/dist'));
const OUT = resolve(arg('out', 'out'));
const PORT = Number(arg('port', 8799));
const SPA = process.argv.includes('--spa');
const TILES = arg('tiles', null) && resolve(arg('tiles'));
const RECORD = process.argv.includes('--record-tiles');
let upstream = null;
/** OpenFreeMap's current tile URL template, as tiles.ts reads it from the TileJSON. */
const upstreamTemplate = () =>
  (upstream ??= fetch('https://tiles.openfreemap.org/planet')
    .then((r) => r.json())
    .then((j) => j.tiles[0]));

async function tile(req, res, url) {
  if (url.pathname === '/tiles/planet') {
    const host = req.headers.host ?? `localhost:${PORT}`;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ tiles: [`http://${host}/tiles/{z}/{x}/{y}.pbf`] }));
  }
  const m = /^\/tiles\/(\d+)\/(\d+)\/(\d+)\.pbf$/.exec(url.pathname);
  if (!m) return res.writeHead(404).end();
  const [, z, x, y] = m;
  const file = join(TILES, z, x, `${y}.pbf`);
  if (!existsSync(file)) {
    if (!RECORD) return res.writeHead(404).end();
    const r = await fetch((await upstreamTemplate()).replace('{z}', z).replace('{x}', x).replace('{y}', y));
    if (r.status !== 200 && r.status !== 204 && r.status !== 404) return res.writeHead(502).end(`upstream ${r.status}`);
    mkdirSync(join(TILES, z, x), { recursive: true });
    writeFileSync(file, r.status === 200 ? Buffer.from(await r.arrayBuffer()) : Buffer.alloc(0));
  }
  const size = statSync(file).size;
  if (!size) return res.writeHead(204).end();
  res.writeHead(200, { 'Content-Type': 'application/x-protobuf', 'Content-Length': size });
  createReadStream(file).pipe(res);
}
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
    if (TILES && req.method === 'GET' && url.pathname.startsWith('/tiles/')) return await tile(req, res, url);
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
}).listen(PORT, '0.0.0.0', () => console.log(`bench on http://localhost:${PORT} (${ROOT}) → ${OUT}`));
