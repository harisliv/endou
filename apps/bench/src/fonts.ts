// The bench's fonts test (ours only): does every face file, the fallback faces' included, paint at the widths the
// layout measures, in this browser? And, on request, a Greek specimen still per theme.
//
//   tests=fonts                    the width checks
//   specimens=track-night,run-…    also one still per listed theme (a theme id in any family)
//
// Every theme's display and body faces lay out a Greek title, a Greek place name, a mixed Latin and Greek line,
// Latin Extended and Orbitron's missing middle dot. For each line, each run (the part one face paints, text.ts
// `faceRuns`) is measured by the browser in its own face and size and summed; the line passes when that is within
// BOX_MARGIN (3%, the share every text box keeps free) of the layout's width. Every face file also gets the
// backend's own check (`checks.faces`: a sample line in that file's characters).

import type { Activity } from '@endou/core/model';
import { THEMES, type Theme } from '@endou/core/story/themes';
import { createBackend } from '@endou/engine/canvas2d';
import type { Node, Scene, Text } from '@endou/engine/drawlist';
import { renderStill } from '@endou/engine/export';
import {
  backdrop,
  caps,
  creditRow,
  displayText,
  kitFaces,
  LEFT,
  RIGHT,
  storyKit,
  storyScene,
  titleBlock,
  upper,
} from '@endou/engine/shell';
import { BOX_MARGIN, loadMetrics } from '@endou/engine/text';

const TITLE = 'Πρωινό τρέξιμο';
const PLACE = 'Άγιος Δημήτριος';
const MIXED = 'Morning run · Πρωινό τρέξιμο · Θεσσαλονίκη';
const LINES = [TITLE, upper(TITLE), PLACE, MIXED, 'Łódź · Plzeň · Şişli', 'TRACK SESSION · 8 × 400 M'];

const ALL = Object.values(THEMES).flat();

export type FontsResult = {
  ok: boolean;
  faceFiles: number;
  lines: number;
  worstFile: { file: string; widthError: number } | null;
  worstLine: { face: string; text: string; widthError: number } | null;
  failures: string[];
  stills: { theme: string; png: Blob }[];
};

export async function fontsTest(activity: Activity, specimens: string[]): Promise<FontsResult> {
  const faces = [...new Set(ALL.flatMap((t) => kitFaces(t)))].sort();
  await loadMetrics(faces);
  const backend = await createBackend({ width: 8, height: 8, faces });
  try {
    const lines = faces.flatMap((face) => LINES.map((text) => ({ face, text })));
    const nodes: Text[] = lines.map((l) => ({
      type: 'text',
      text: l.text,
      face: l.face,
      x: 0,
      y: 0,
      size: 10,
      fill: '#000',
    }));
    await backend.prepare(nodes);
    const checked = backend.checkLines(lines);
    const files = Object.entries(backend.checks.faces);
    const failures = [
      ...files
        .filter(([, c]) => !c.loaded || c.widthError > BOX_MARGIN)
        .map(
          ([file, c]) => `${file}: ${c.loaded ? `width off by ${(c.widthError * 100).toFixed(2)}%` : 'did not load'}`,
        ),
      ...checked
        .filter((c) => !(c.widthError <= BOX_MARGIN))
        .map((c) => `${c.face} "${c.text}": width off by ${(c.widthError * 100).toFixed(2)}%`),
    ];
    const worstFile = files.reduce<FontsResult['worstFile']>(
      (w, [file, c]) => (!w || c.widthError > w.widthError ? { file, widthError: c.widthError } : w),
      null,
    );
    const worstLine = checked.reduce<FontsResult['worstLine']>(
      (w, c) => (!w || c.widthError > w.widthError ? { face: c.face, text: c.text, widthError: c.widthError } : w),
      null,
    );
    const stills: FontsResult['stills'] = [];
    for (const id of specimens) {
      const theme = ALL.find((t) => t.id === id);
      if (!theme) throw new Error(`No theme "${id}"`);
      stills.push({ theme: id, png: await renderStill(greekSpecimen(theme, activity), 0) });
    }
    return {
      ok: failures.length === 0,
      faceFiles: files.length,
      lines: checked.length,
      worstFile,
      worstLine,
      failures: failures.slice(0, 20),
      stills,
    };
  } finally {
    backend.dispose();
  }
}

/**
 * One still of a theme with Greek where a story prints it: the caption with the place, the title in capitals as a
 * header label, the title as a two-line title block, the place in the medium weight, a mixed line in the body
 * caps, Latin Extended in the body, and the shell's credits.
 */
export function greekSpecimen(theme: Theme, activity: Activity): Scene {
  const kit = storyKit({ theme });
  const row = creditRow(kit, activity);
  return storyScene(kit, activity, {
    frames: 1,
    frame: () => {
      const nodes: Node[] = [
        ...backdrop(theme, 0),
        caps(kit, upper(`${TITLE} · ${PLACE}`), { left: LEFT, right: RIGHT, top: 210, size: 28, tracking: 0.18 }),
        displayText(kit, upper(TITLE), { weight: 'heavy', px: 112, left: LEFT, right: RIGHT, y: 360 }),
        ...titleBlock(kit, `${TITLE} στη ${PLACE}`, {
          left: LEFT,
          right: RIGHT,
          top: 420,
          height: 240,
          faceId: kit.display('heavy'),
          size: kit.fs(96),
          lineHeight: 104,
        }),
        displayText(kit, PLACE, { weight: 'medium', px: 96, left: LEFT, right: RIGHT, y: 760 }),
        caps(kit, MIXED, { left: LEFT, right: RIGHT, y: 840 }),
        displayText(kit, 'Łódź · Plzeň · Şişli · Ørsted', { weight: 'bold', px: 72, left: LEFT, right: RIGHT, y: 940 }),
        caps(kit, `${theme.id} · ${kit.display('heavy')} + ${kit.body('regular')}`, {
          left: LEFT,
          right: RIGHT,
          y: 1100,
          tracking: 0.1,
        }),
      ];
      const drawn = row.draw(1000);
      nodes.push(...drawn.nodes);
      return { nodes, credit: drawn.credit, closing: true };
    },
  });
}
