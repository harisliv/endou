// Saving a large export to the app's cache in pieces, then sharing it.
import { expect, test, vi } from 'vite-plus/test';

vi.mock('@capacitor/filesystem', () => ({ Directory: { Cache: 'CACHE' }, Filesystem: {} }));
vi.mock('@capacitor/share', () => ({ Share: {} }));

const { CHUNK, base64Of, shareInApp, writeToCache } = await import('./share');

function fakeFs() {
  const files = new Map<string, Uint8Array[]>();
  const calls: string[] = [];
  const decode = (b64: string) => new Uint8Array(Buffer.from(b64, 'base64'));
  return {
    files,
    calls,
    rmdir: vi.fn(async () => {
      calls.push('rmdir');
      files.clear();
    }),
    writeFile: vi.fn(async ({ path, data }: { path: string; data: string }) => {
      calls.push('write');
      files.set(path, [decode(data)]);
      return { uri: '' };
    }),
    appendFile: vi.fn(async ({ path, data }: { path: string; data: string }) => {
      calls.push('append');
      files.get(path)!.push(decode(data));
    }),
    getUri: vi.fn(async ({ path }: { path: string }) => ({ uri: `file:///cache/${path}` })),
  };
}

const joined = (parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) out.set(p, (at += p.length) - p.length);
  return out;
};

test('a 20 MB file goes over the bridge in pieces and arrives byte for byte', async () => {
  const bytes = new Uint8Array(20 * 1024 * 1024 + 7);
  for (let i = 0; i < bytes.length; i += 4093) bytes[i] = i % 251;
  const fs = fakeFs();
  const uri = await writeToCache(new Blob([bytes]), 'My run: 5 km.mp4', fs as never);
  expect(uri).toBe('file:///cache/exports/My-run-5-km.mp4');
  expect(fs.calls).toEqual(['rmdir', 'write', ...Array(Math.ceil(bytes.length / CHUNK) - 1).fill('append')]);
  const back = joined(fs.files.get('exports/My-run-5-km.mp4')!);
  expect(back.length).toBe(bytes.length);
  // Compared by hand: a failing deep equal of 20 MB would print all of it.
  let differ = -1;
  for (let i = 0; i < bytes.length && differ < 0; i++) if (back[i] !== bytes[i]) differ = i;
  expect(differ).toBe(-1);
});

test('base64 of a blob matches btoa', async () => {
  expect(await base64Of(new Blob(['endou']))).toBe(btoa('endou'));
});

test('share reports shared, cancelled or failed', async () => {
  const file = new File([new Uint8Array(10)], 'story.mp4', { type: 'video/mp4' });
  const share = { share: vi.fn(async () => ({ activityType: 'x' })) };
  expect(await shareInApp(file, { fs: fakeFs() as never, share })).toBe('shared');
  expect(share.share).toHaveBeenCalledWith({ files: ['file:///cache/exports/story.mp4'] });
  share.share.mockRejectedValueOnce(new Error('Share canceled'));
  expect(await shareInApp(file, { fs: fakeFs() as never, share })).toBe('cancelled');
  const broken = fakeFs();
  broken.writeFile.mockRejectedValueOnce(new Error('disk full'));
  expect(await shareInApp(file, { fs: broken as never, share })).toBe('failed');
});
