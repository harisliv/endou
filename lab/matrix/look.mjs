// Remotion against our engine, frame by frame, for one target: prints the differences and writes
// side-by-side images (Remotion | ours | where they differ).   node lab/matrix/look.mjs <frames dir> <out dir>
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { decodePng, difference, encodePng, sideBySide } from './png.mjs';

const [dir, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
for (const file of readdirSync(dir)
  .filter((f) => f.startsWith('remotion-'))
  .sort()) {
  const other = file.replace('remotion-', 'ours-');
  try {
    const a = decodePng(readFileSync(join(dir, file)));
    const b = decodePng(readFileSync(join(dir, other)));
    const d = difference(a, b);
    console.log(
      `${file.replace('remotion-', '').replace('.png', '')}: pixels ${(d.pixels * 100).toFixed(2)}%  areas ${(d.areas * 100).toFixed(2)}%  mean ${d.mean}`,
    );
    writeFileSync(join(out, file.replace('remotion-', 'side-')), encodePng(sideBySide(a, b)));
  } catch (e) {
    console.log(`${file}: ${e.message}`);
  }
}
