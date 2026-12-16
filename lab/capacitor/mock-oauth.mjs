// A stand-in for WorkOS AuthKit and Strava's OAuth, for proving the apps' sign-in sheet and Strava redirect on
// a simulator or emulator (lab/capacitor/README.md). No dependencies.
//
//   node lab/capacitor/mock-oauth.mjs --out out [--port 8790]
//
//   GET  /user_management/authorize   AuthKit: remembers the PKCE challenge, 302s to redirect_uri with a code
//   POST /user_management/authenticate code (checks the PKCE verifier) or refresh_token (rotates, once each)
//   GET  /oauth/authorize              Strava: 302s to redirect_uri with code, state and scope
//   POST /report                       what the app's /native-lab page saw (appended to <out>/native-lab.jsonl)
//
// Every request is logged to <out>/mock-oauth.jsonl, so the run shows what the app really sent.
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { appendFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const OUT = resolve(arg('out', 'out'));
const PORT = Number(arg('port', 8790));
mkdirSync(OUT, { recursive: true });

const challenges = new Map(); // code -> challenge
const live = new Set(); // refresh tokens that still work
let issued = 0;

const log = (entry) => {
  appendFileSync(join(OUT, 'mock-oauth.jsonl'), JSON.stringify({ t: Date.now(), ...entry }) + '\n');
  console.log(`[mock-oauth] ${entry.event} ${entry.detail ?? ''}`);
};
const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const jwt = (claims) => `${b64url(Buffer.from('{"alg":"none"}'))}.${b64url(Buffer.from(JSON.stringify(claims)))}.mock`;

function tokens() {
  const refresh = `refresh-${++issued}-${b64url(randomBytes(6))}`;
  live.add(refresh);
  const now = Math.floor(Date.now() / 1000);
  return {
    user: { object: 'user', id: 'user_mock', email: 'mock@endou.test', first_name: 'Mock', last_name: 'Athlete' },
    access_token: jwt({ sub: 'user_mock', sid: 'session_mock', iat: now, exp: now + 300 }),
    refresh_token: refresh,
  };
}

const body = (req) =>
  new Promise((ok) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => ok(Buffer.concat(chunks).toString('utf8')));
  });

const json = (res, status, data) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(data));
};

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const q = url.searchParams;
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', '*');
  if (req.method === 'OPTIONS') return res.end();

  if (url.pathname === '/user_management/authorize') {
    const ok =
      q.get('response_type') === 'code' && q.get('code_challenge_method') === 'S256' && !!q.get('code_challenge');
    const code = `code-${b64url(randomBytes(6))}`;
    challenges.set(code, q.get('code_challenge'));
    const to = new URL(q.get('redirect_uri'));
    to.searchParams.set(ok ? 'code' : 'error', ok ? code : 'invalid_request');
    to.searchParams.set('state', q.get('state') ?? '');
    log({
      event: 'workos-authorize',
      detail: q.get('redirect_uri'),
      query: Object.fromEntries(q),
      redirect: to.href,
      ok,
    });
    res.writeHead(302, { location: to.href });
    return res.end();
  }

  if (url.pathname === '/user_management/authenticate' && req.method === 'POST') {
    const raw = await body(req);
    let grant = {};
    try {
      grant = JSON.parse(raw);
    } catch {
      /* logged below as a bad request */
    }
    if (grant.grant_type === 'authorization_code') {
      const challenge = challenges.get(grant.code);
      challenges.delete(grant.code);
      const proof = grant.code_verifier ? b64url(createHash('sha256').update(grant.code_verifier).digest()) : null;
      const ok = !!challenge && proof === challenge && grant.client_id === 'client_mock';
      log({
        event: 'workos-code-exchange',
        detail: ok ? 'PKCE verified' : 'REFUSED',
        ok,
        origin: req.headers.origin ?? null,
        contentType: req.headers['content-type'],
      });
      return ok ? json(res, 200, tokens()) : json(res, 400, { error: 'invalid_grant' });
    }
    if (grant.grant_type === 'refresh_token') {
      const ok = live.delete(grant.refresh_token);
      log({
        event: 'workos-refresh',
        detail: ok ? `rotated ${grant.refresh_token}` : `REFUSED ${grant.refresh_token}`,
        ok,
      });
      return ok ? json(res, 200, tokens()) : json(res, 400, { error: 'invalid_grant' });
    }
    log({ event: 'workos-bad-request', detail: raw.slice(0, 200) });
    return json(res, 400, { error: 'unsupported_grant_type' });
  }

  if (url.pathname === '/oauth/authorize') {
    const to = new URL(q.get('redirect_uri'));
    to.searchParams.set('state', q.get('state') ?? '');
    to.searchParams.set('code', `strava-${b64url(randomBytes(6))}`);
    to.searchParams.set('scope', 'read,activity:read');
    log({ event: 'strava-authorize', detail: q.get('redirect_uri'), query: Object.fromEntries(q), redirect: to.href });
    res.writeHead(302, { location: to.href });
    return res.end();
  }

  if (url.pathname === '/report' && req.method === 'POST') {
    const raw = await body(req);
    appendFileSync(join(OUT, 'native-lab.jsonl'), raw.trim() + '\n');
    console.log(`[native-lab] ${raw.slice(0, 400)}`);
    return json(res, 200, { ok: true });
  }

  res.writeHead(404);
  res.end('not found');
}).listen(PORT, () => console.log(`[mock-oauth] listening on :${PORT}, writing to ${OUT}`));
