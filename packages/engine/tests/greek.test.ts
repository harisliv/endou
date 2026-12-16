// Greek (and Latin Extended) in every theme: each theme's display and body faces lay out a Greek title, a Greek
// place name and a mixed Latin and Greek line at every size the shell sets text, with no overflow and no Greek
// glyph dropped; capitals drop Greek accents. The browser side (painted widths of the fallback runs against these)
// is the backend's checks (canvas2d.ts `checkLines`, `checks.faces`), which the bench's fonts test reports.

import { beforeAll, describe, expect, test } from 'vite-plus/test';
import type { Activity } from '@endou/core/model';
import { THEMES, type Theme } from '@endou/core/story/themes';
import { buildActivity } from '@endou/core/strava/group';
import { demoActivities, demoStreams } from '@endou/story/strava/demo';
import { textNodes, type Text } from '../src/drawlist';
import {
  accentedCaps,
  caps,
  checkStory,
  displayText,
  kitFaces,
  LEFT,
  RIGHT,
  storyKit,
  storyScene,
  titleBlock,
  upper,
  type Kit,
} from '../src/shell';
import { clean, face, faceRuns, glyphFace, glyphRun, loadMetrics, measure, textExtent } from '../src/text';

const ALL = Object.values(THEMES).flat();
/** One theme per display and body pairing: the layout depends on nothing else. */
const PAIRS = [...new Map(ALL.map((t) => [`${t.font}/${t.body}`, t])).values()];

const TITLE = 'Πρωινό τρέξιμο';
const PLACE = 'Άγιος Δημήτριος';
const MIXED = 'Morning run · Πρωινό τρέξιμο · Θεσσαλονίκη';
const TEXTS = [TITLE, PLACE, MIXED, upper(TITLE), upper(PLACE), upper(MIXED)];
const GREEK = /\p{Script=Greek}/u;

/** The sizes the shell sets text at: display sizes go through kit.fs(), caps and credits are body sizes. */
const DISPLAY_PX = [40, 96, 112, 132, 200];
const CAPS = [
  { size: 24, tracking: 0.2 }, // caps() default, stat labels
  { size: 24, tracking: 0.12 }, // the credit row
  { size: 28, tracking: 0.18 }, // the header's caption, the card head
  { size: 24, tracking: 0 }, // the source credits
];
/** The full column, and a header label's box beside a clock. */
const BOXES = [
  { left: LEFT, right: RIGHT },
  { left: LEFT, right: 640 },
];

let run: Activity;
beforeAll(async () => {
  await loadMetrics([...new Set(ALL.flatMap((t) => kitFaces(t)))]);
  const { activities } = await demoActivities();
  const summary = activities.find((a) => a.name === 'Track Tuesday 8×400')!;
  run = buildActivity([{ summary, streams: await demoStreams(summary.id) }]);
});

/** A laid out text: inside its box, and every character of `source` either painted or cut off by an ellipsis. */
function expectWhole(n: Text, source: string) {
  const [x0, x1] = textExtent(n);
  expect(x0).toBeGreaterThanOrEqual(n.box![0] - 0.5);
  expect(x1).toBeLessThanOrEqual(n.box![1] + 0.5);
  const kept = n.text.endsWith('…') ? n.text.slice(0, -1).trimEnd() : n.text;
  expect(source.startsWith(kept)).toBe(true);
  // Every glyph has a face that paints it; at full length that means every Greek letter of the source.
  expect(glyphRun(face(n.face), n.text, n.size, n.tracking).known.every(Boolean)).toBe(true);
  if (!n.text.endsWith('…')) expect(n.text).toBe(source);
}

const facesOf = (kit: Kit) => ({
  display: [kit.display('heavy'), kit.display('bold'), kit.display('medium')],
  body: [kit.body('regular'), kit.body('strong')],
});

describe('Greek in every theme', () => {
  test.each(PAIRS.map((t) => [`${t.font} + ${t.body}`, t] as [string, Theme]))(
    '%s: no Greek glyph is dropped',
    (_n, t) => {
      const kit = storyKit({ theme: t });
      const { display, body } = facesOf(kit);
      for (const id of [...display, ...body]) {
        const f = face(id);
        for (const text of TEXTS) {
          expect(clean(f, text)).toBe(text);
          for (const c of text) expect(glyphFace(f, c)).not.toBeNull();
        }
        // Greek is set in a face that has it, its capitals as tall as the theme face's (within the scale bounds).
        const g = glyphFace(f, 'Π')!;
        const ratio = (g.face.capHeight * g.scale) / f.capHeight;
        expect(ratio).toBeGreaterThan(0.85);
        expect(ratio).toBeLessThan(1.2);
      }
    },
  );

  test.each(PAIRS.map((t) => [`${t.font} + ${t.body}`, t] as [string, Theme]))(
    '%s: Greek fits its box at every size the shell uses',
    (_n, t) => {
      const kit = storyKit({ theme: t });
      for (const box of BOXES) {
        for (const text of TEXTS) {
          for (const px of DISPLAY_PX)
            for (const weight of ['heavy', 'bold', 'medium'] as const)
              expectWhole(displayText(kit, text, { ...box, weight, px, y: 400 }), text);
          for (const c of CAPS) expectWhole(caps(kit, text, { ...box, ...c, y: 400 }), text);
          // A title over two lines: every line in its box, nothing dropped but what the ellipsis cuts.
          const lines = titleBlock(kit, text, {
            ...box,
            top: 300,
            height: 240,
            faceId: kit.display('heavy'),
            size: kit.fs(112),
            lineHeight: 120,
          });
          const joined = lines.map((l) => l.text).join(' ');
          for (const l of lines) {
            const [x0, x1] = textExtent(l);
            expect(x0).toBeGreaterThanOrEqual(l.box![0] - 0.5);
            expect(x1).toBeLessThanOrEqual(l.box![1] + 0.5);
          }
          const kept = joined.endsWith('…') ? joined.slice(0, -1).trimEnd() : joined;
          expect(text.startsWith(kept)).toBe(true);
        }
      }
    },
  );

  test('the full column holds a Greek title whole at the header size in every theme', () => {
    for (const t of PAIRS) {
      const kit = storyKit({ theme: t });
      const n = displayText(kit, upper(TITLE), { left: LEFT, right: RIGHT, weight: 'heavy', px: 112, y: 400 });
      expect(n.text).toBe('ΠΡΩΙΝΟ ΤΡΕΞΙΜΟ');
    }
  });

  test('a mixed line is measured run by run, each in its own face', () => {
    const t = ALL.find((x) => x.font === 'bebas')!;
    const kit = storyKit({ theme: t });
    const f = face(kit.display('heavy'));
    const runs = faceRuns(f, MIXED);
    expect(runs.map((r) => r.face)).toEqual([
      'bebas-neue-400',
      'sofia-sans-extra-condensed-700',
      'bebas-neue-400',
      'sofia-sans-extra-condensed-700',
      'bebas-neue-400',
      'sofia-sans-extra-condensed-700',
    ]);
    expect(runs.map((r) => r.text).join('')).toBe(MIXED);
    // The line is the sum of its runs (kerning stays inside a run).
    const sum = runs.reduce((w, r) => w + measure(face(r.face), r.text, 100 * r.scale), 0);
    expect(measure(f, MIXED, 100)).toBeCloseTo(sum, 6);
    // Pure Latin is untouched by the fallbacks.
    expect(faceRuns(f, 'Morning run 42 km')).toHaveLength(1);
  });

  test("Orbitron's middle dot and Polish letters paint in the fallback; emoji and Cyrillic still drop", () => {
    const orbitron = face(storyKit({ theme: ALL.find((x) => x.font === 'orbitron')! }).display('bold'));
    expect(glyphFace(orbitron, '·')!.face.id).toMatch(/^geologica-/);
    expect(clean(orbitron, 'TRACK · 8 × 400 M')).toBe('TRACK · 8 × 400 M');
    for (const t of PAIRS) {
      const f = face(storyKit({ theme: t }).display('heavy'));
      expect(clean(f, 'Łódź Plzeň Şişli')).toBe('Łódź Plzeň Şişli');
      expect(clean(f, 'Run 🏃 Москва')).toBe('Run');
    }
  });
});

describe('capitals', () => {
  test('upper() drops Greek accents, as Greek typesetting does, and leaves Latin alone', () => {
    expect(upper(TITLE)).toBe('ΠΡΩΙΝΟ ΤΡΕΞΙΜΟ');
    expect(upper(PLACE)).toBe('ΑΓΙΟΣ ΔΗΜΗΤΡΙΟΣ');
    expect(upper('Θεσσαλονίκη')).toBe('ΘΕΣΣΑΛΟΝΙΚΗ');
    expect(upper('Garmin Forerunner 965')).toBe('GARMIN FORERUNNER 965');
    expect(upper('Zürich Café')).toBe('ZÜRICH CAFÉ');
    expect(GREEK.test(upper(MIXED))).toBe(true);
  });

  test('the shell check catches capitals that kept their accents', () => {
    expect(accentedCaps(TITLE.toUpperCase())).toBe(true);
    expect(accentedCaps(upper(TITLE))).toBe(false);
    // Title case keeps its accents: Άγιος is right.
    expect(accentedCaps(PLACE)).toBe(false);
    const kit = storyKit({ theme: ALL[0] });
    const scene = storyScene(kit, run, {
      frames: 2,
      frame: (f) => ({
        nodes: [
          caps(kit, f ? TITLE.toUpperCase() : upper(TITLE), { left: LEFT, right: RIGHT, y: 300 }),
          { type: 'rect', x: 0, y: 0, w: 1, h: 1, fill: kit.t.bg },
        ],
        credit: { top: 392 },
        closing: true,
      }),
    });
    expect(checkStory(scene, run, { frames: [0] }).problems).toEqual([]);
    expect(checkStory(scene, run, { frames: [1] }).problems).toEqual(['1 capitals keep Greek accents (use upper())']);
    expect(textNodes(scene.sceneAt(0)).some((n) => n.text === 'ΠΡΩΙΝΟ ΤΡΕΞΙΜΟ')).toBe(true);
  });
});
