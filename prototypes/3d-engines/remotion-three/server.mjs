// Serves the production build and takes uploads (the exported video, test stills) into a folder.
import { createReadStream, createWriteStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { gzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';

export const ROOT = fileURLToPath(new URL('.', import.meta.url));
export const RESULTS = join(ROOT, '..', 'results');
export const PORT = 5303;

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2' };

export async function serve(uploadDir) {
  const dist = join(ROOT, 'dist');
  mkdirSync(uploadDir, { recursive: true });
  const jsServed = new Map();
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    if (req.method === 'POST' && url.pathname === '/upload') {
      const name = (url.searchParams.get('name') ?? 'upload.bin').replace(/[^\w.-]/g, '');
      await pipeline(req, createWriteStream(join(uploadDir, name)));
      return res.end('ok');
    }
    let file = normalize(join(dist, url.pathname === '/' ? 'index.html' : url.pathname));
    if (!file.startsWith(dist) || !existsSync(file) || !statSync(file).isFile()) {
      res.statusCode = 404;
      return res.end('not found');
    }
    if (extname(file) === '.js' && !jsServed.has(file)) jsServed.set(file, gzipSync(readFileSync(file)).length);
    res.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream');
    createReadStream(file).pipe(res);
  });
  await new Promise((ok, fail) => server.once('error', fail).listen(PORT, '127.0.0.1', ok));
  return {
    url: `http://localhost:${PORT}`,
    jsGzipKB: () => Math.round([...jsServed.values()].reduce((a, b) => a + b, 0) / 1024),
    close: () => server.close(),
  };
}
