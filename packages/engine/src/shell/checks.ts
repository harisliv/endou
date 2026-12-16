// The checks every ported story must pass on every frame, in Node (vp test) and in the browser harnesses:
// numbers are finite, text stays in its box and in a listed face, capitals have no Greek accents, the device credit
// is on every frame of a Garmin activity and the source credits on the closing card, both last in the list,
// untransformed.

import type { Activity } from '@endou/core/model';
import { HEIGHT, WIDTH } from '@endou/core/story/timeline';
import { textNodes, type Image, type Node, type Scene, type Text } from '../drawlist';
import { textExtent } from '../text';
import { deviceCreditText, MAP_CREDIT } from './credits';

/** How many numbers in a draw list are NaN or infinite (a bad division never reaches a canvas). */
export function nonFinite(nodes: Node[]): number {
  let bad = 0;
  const walk = (v: unknown) => {
    if (typeof v === 'number') {
      if (!Number.isFinite(v)) bad++;
    } else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(nodes);
  return bad;
}

/** Every image node in a list, with groups walked. */
export function imageNodes(nodes: Node[], out: Image[] = []): Image[] {
  for (const n of nodes) {
    if (n.type === 'image') out.push(n);
    else if (n.type === 'group') imageNodes(n.children, out);
  }
  return out;
}

/** Texts that leave the box their layout promised (half a pixel of rounding allowed). */
export function overflows(nodes: Node[]): Text[] {
  return textNodes(nodes).filter((n) => {
    if (!n.box) return false;
    const [x0, x1] = textExtent(n);
    return x0 < n.box[0] - 0.5 || x1 > n.box[1] + 0.5;
  });
}

/** Greek capitals with a tonos (Ά Έ Ή Ί Ό Ύ Ώ). */
const TONOS_CAPS = /[\u0386\u0388-\u038A\u038C\u038E\u038F]/u;

/**
 * True when a text is set in capitals (two letters or more, none lower case) and keeps a Greek accent: it was
 * uppercased with toUpperCase() instead of `upper()` (shell/type.ts), which drops them as Greek typesetting does.
 */
export function accentedCaps(text: string): boolean {
  const letters = text.match(/\p{L}/gu);
  return !!letters && letters.length > 1 && text === text.toUpperCase() && TONOS_CAPS.test(text);
}

/** True when a top-level text is the device credit: whole, or cut to fit with an ellipsis. */
function isCredit(n: Node, credit: string): n is Text {
  if (n.type !== 'text') return false;
  if (n.text === credit) return true;
  return n.text.endsWith('…') && credit.startsWith(n.text.slice(0, -1).trimEnd());
}

const inFrame = (n: Text) => {
  const [x0, x1] = textExtent(n);
  return x0 >= 0 && x1 <= WIDTH && n.y - n.size >= 0 && n.y <= HEIGHT;
};

export type StoryCheck = {
  frames: number;
  problems: string[];
  /** Up to a dozen of the problems, with frame numbers. */
  examples: string[];
};

/**
 * Runs every check on every frame (or on `frames`). `closing` is the frame the closing card is fully up on,
 * usually the last. Returns the problems found; an empty list passes.
 */
export function checkStory(
  scene: Scene,
  activity: Activity,
  { frames, closing = scene.frames - 1 }: { frames?: number[]; closing?: number } = {},
): StoryCheck {
  const faces = new Set(scene.faces);
  const credit = deviceCreditText(activity);
  const counts = new Map<string, number>();
  const examples: string[] = [];
  const note = (kind: string, example: string) => {
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
    if (examples.length < 12) examples.push(example);
  };
  const list = frames ?? Array.from({ length: scene.frames }, (_, f) => f);
  for (const f of list) {
    const nodes = scene.sceneAt(f);
    const bad = nonFinite(nodes);
    if (bad) note('numbers are not finite', `frame ${f}: ${bad} numbers are not finite`);
    for (const n of textNodes(nodes)) {
      if (!faces.has(n.face)) note('text in a face scene.faces does not list', `frame ${f}: "${n.text}" in ${n.face}`);
      if (!n.box) note('text without a box', `frame ${f}: "${n.text}" has no box`);
      if (accentedCaps(n.text))
        note('capitals keep Greek accents (use upper())', `frame ${f}: "${n.text}" is in capitals with accents`);
    }
    for (const n of imageNodes(nodes))
      if (!scene.images?.[n.id])
        note('images the scene does not list', `frame ${f}: image "${n.id}" is not in scene.images`);
    for (const n of overflows(nodes)) {
      const [x0, x1] = textExtent(n);
      note(
        'texts leave their box',
        `frame ${f}: "${n.text}" ${x0.toFixed(1)}–${x1.toFixed(1)} leaves ${n.box![0]}–${n.box![1]}`,
      );
    }
    if (credit) {
      // The shell adds the credit at the top level, after everything the story draws.
      const tail = nodes.slice(-2);
      const found = tail.find((n) => isCredit(n, credit));
      if (!found) note('frames miss the device credit', `frame ${f}: no "${credit}" at the end of the draw list`);
      else if (!inFrame(found)) note('frames put the device credit off screen', `frame ${f}: the credit is off screen`);
    }
  }
  if (closing >= 0 && (scene as { mapCredit?: boolean }).mapCredit) {
    // The map credit, whole and at full strength: no faded group on the way to either line.
    const lines: string[] = [];
    const walk = (ns: Node[]) => {
      for (const n of ns) {
        if (n.type === 'text') lines.push(n.text);
        else if (n.type === 'group' && (n.opacity ?? 1) >= 1) walk(n.children);
      }
    };
    walk(scene.sceneAt(closing));
    if (!MAP_CREDIT.every((t) => lines.includes(t)))
      note('closing cards miss the map credit', `frame ${closing}: no "${MAP_CREDIT[0]}" at full strength`);
  }
  if (closing >= 0) {
    const last = scene.sceneAt(closing).at(-1);
    if (!last || last.type !== 'text' || !last.text.startsWith('Made with endou'))
      note('closing cards miss the source credits', `frame ${closing}: the last node is not "Made with endou …"`);
    else if (activity.source.from === 'strava' && !last.text.includes('Powered by Strava'))
      note('closing cards miss "Powered by Strava"', `frame ${closing}: "${last.text}"`);
  }
  return {
    frames: list.length,
    problems: [...counts].map(([kind, n]) => `${n} ${kind}`),
    examples,
  };
}
