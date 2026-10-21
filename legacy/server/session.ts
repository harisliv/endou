// Encrypted cookie helpers. Strava tokens live only in an HttpOnly cookie,
// sealed with AES-GCM, so there is no database and page scripts never see them.

const enc = new TextEncoder();
const dec = new TextDecoder();

async function keyFrom(secret: string) {
  const raw = await crypto.subtle.digest('SHA-256', enc.encode(secret));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

const b64url = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64url');
const unb64url = (s: string) => new Uint8Array(Buffer.from(s, 'base64url'));

export async function seal(value: unknown, secret: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFrom(secret), enc.encode(JSON.stringify(value)));
  return `${b64url(iv)}.${b64url(new Uint8Array(data))}`;
}

/** Null when the cookie is missing, tampered with, or sealed with another secret. */
export async function unseal<T>(sealed: string | undefined, secret: string): Promise<T | null> {
  if (!sealed) return null;
  const [iv, data] = sealed.split('.');
  if (!iv || !data) return null;
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64url(iv) }, await keyFrom(secret), unb64url(data));
    return JSON.parse(dec.decode(plain)) as T;
  } catch {
    return null;
  }
}

export function readCookie(request: Request, name: string): string | undefined {
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const eq = part.indexOf('=');
    if (eq > 0 && part.slice(0, eq).trim() === name) return decodeURIComponent(part.slice(eq + 1).trim());
  }
  return undefined;
}

export function cookie(request: Request, name: string, value: string, maxAgeSeconds: number): string {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${name}=${encodeURIComponent(value)}; Path=/api/strava; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure}`;
}
