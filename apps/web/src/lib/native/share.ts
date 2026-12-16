// Sharing an exported story from the iOS and Android apps. A web view's navigator.share can't hand a 15–25 MB
// file to the system, so the file is written to the app's cache in pieces (Capacitor Filesystem) and shared
// from there with the native share sheet (Capacitor Share). From that sheet the athlete picks Instagram, or
// Save Video (iOS, into Photos: NSPhotoLibraryAddUsageDescription) / Photos or Files (Android: shared through
// the app's FileProvider, so no storage permission). Takes any Blob: Remotion's MP4 today, the engine's later.

import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

type Fs = Pick<typeof Filesystem, 'writeFile' | 'appendFile' | 'getUri' | 'rmdir'>;
type Sh = Pick<typeof Share, 'share'>;

const DIR = 'exports';
/** 3 MiB of file per bridge call: about 4 MB of base64, so a 25 MB story never sits in memory as one string. */
export const CHUNK = 3 * 1024 * 1024;

export async function base64Of(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Only the newest export is kept: the cache folder is emptied before each one. */
export async function writeToCache(file: Blob, name: string, fs: Fs = Filesystem): Promise<string> {
  await fs.rmdir({ path: DIR, directory: Directory.Cache, recursive: true }).catch(() => {});
  const path = `${DIR}/${name.replace(/[^\w.-]+/g, '-')}`;
  for (let at = 0; at < Math.max(file.size, 1); at += CHUNK) {
    const data = await base64Of(file.slice(at, at + CHUNK));
    if (at === 0) await fs.writeFile({ path, data, directory: Directory.Cache, recursive: true });
    else await fs.appendFile({ path, data, directory: Directory.Cache });
  }
  return (await fs.getUri({ path, directory: Directory.Cache })).uri;
}

export async function shareInApp(
  file: File,
  deps: { fs?: Fs; share?: Sh } = {},
): Promise<'shared' | 'cancelled' | 'failed'> {
  try {
    const uri = await writeToCache(file, file.name, deps.fs);
    await (deps.share ?? Share).share({ files: [uri] });
    return 'shared';
  } catch (e) {
    return /cancel/i.test(String((e as Error)?.message ?? e)) ? 'cancelled' : 'failed';
  }
}
