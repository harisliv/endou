// Strava tokens are sealed with AES-GCM before they reach the database (key in the TOKEN_ENCRYPTION_KEY env var),
// on top of Convex's own encryption, so a leaked export doesn't leak Strava access.

const enc = new TextEncoder();
const dec = new TextDecoder();

let cached: { secret: string; key: Promise<CryptoKey> } | null = null;

function key(): Promise<CryptoKey> {
  const secret = process.env.TOKEN_ENCRYPTION_KEY;
  if (!secret) throw new Error('TOKEN_ENCRYPTION_KEY is not set');
  if (cached?.secret !== secret) {
    cached = {
      secret,
      key: crypto.subtle
        .digest('SHA-256', enc.encode(secret))
        .then((raw) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt'])),
    };
  }
  return cached.key;
}

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function seal(plain: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(), enc.encode(plain));
  return `${b64(iv)}.${b64(new Uint8Array(data))}`;
}

export async function unseal(sealed: string): Promise<string> {
  const [iv, data] = sealed.split('.');
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await key(), unb64(data));
  return dec.decode(plain);
}
