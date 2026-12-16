// Handing an exported story to the athlete on the website: the share sheet on phones, a download elsewhere.
// Inside the iOS and Android apps, lib/native/share.ts does it with Capacitor instead.

/** True on phones whose share sheet accepts this file (iOS Safari, Android Chrome). */
export function canShareFile(file: File): boolean {
  return !!navigator.canShare?.({ files: [file] });
}

/**
 * Opens the share sheet with the file; the athlete picks Instagram → Story from there.
 * Must run directly inside a tap handler: browsers drop the user gesture after a few
 * seconds, so never await anything slow (like rendering) before calling this.
 */
export async function shareFile(file: File): Promise<'shared' | 'cancelled' | 'failed'> {
  try {
    await navigator.share({ files: [file] });
    return 'shared';
  } catch (e) {
    return e instanceof DOMException && e.name === 'AbortError' ? 'cancelled' : 'failed';
  }
}

export function downloadFile(file: File): void {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
