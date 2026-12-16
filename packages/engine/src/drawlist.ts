// The draw list: what one frame of a story looks like, as plain data.
//
// `sceneAt(frame)` is a pure function from a frame number to a list of these nodes, with no DOM, canvas or
// framework. A backend draws the list; the same list drives the preview, the still and the export.
// This is the whole vocabulary: a story can only use what is here, and something enters this file only
// after it is proven on every supported device (plan §0).

/** '#rgb', '#rrggbb', '#rrggbbaa' or 'rgba(r,g,b,a)', or a gradient in the node's own coordinates. */
export type Paint =
  | string
  | { linear: [x0: number, y0: number, x1: number, y1: number]; stops: [offset: number, color: string][] }
  | { radial: [cx: number, cy: number, r: number]; stops: [offset: number, color: string][] };

export type Clip = { rect: [x: number, y: number, w: number, h: number, r?: number] } | { d: string };

/**
 * Transform order: translate(x, y), then rotate (degrees), then scale, around the group's origin.
 * opacity, blend and blur apply to the group as one composited layer; clip cuts its output.
 * blur is in px (Gaussian sigma = blur / 2), always drawn by our own CPU blur.
 */
export type Group = {
  type: 'group';
  x?: number;
  y?: number;
  scale?: number;
  /** Vertical scale on top of `scale` (CSS scale(s, s × scaleY)): the totals card's unfold, ellipses. */
  scaleY?: number;
  rotate?: number;
  opacity?: number;
  blend?: 'normal' | 'screen' | 'multiply' | 'plus';
  blur?: number;
  clip?: Clip;
  children: Node[];
};

export type Rect = { type: 'rect'; x: number; y: number; w: number; h: number; r?: number; fill: Paint };

/** SVG path data with absolute M, L, C, Q and Z only. */
export type Path = {
  type: 'path';
  d: string;
  fill?: Paint;
  stroke?: Paint;
  width?: number;
  cap?: 'butt' | 'round' | 'square';
  join?: 'miter' | 'round' | 'bevel';
};

/**
 * One line of text in a bundled face. `y` is the alphabetic baseline; `tracking` is in em, added after
 * every glyph. The glyphs go where the font metrics put them (text.ts), never where a browser would.
 * `box` is the left and right edge the layout promised to stay inside; the overflow test checks it.
 */
export type Text = {
  type: 'text';
  text: string;
  x: number;
  y: number;
  size: number;
  face: string;
  fill: Paint;
  align?: 'left' | 'center' | 'right';
  tracking?: number;
  box?: [left: number, right: number];
  /**
   * An outline `width` px wide round every glyph, with round joins, painted before the fill: a halo in the
   * background colour so text reads over the lines under it (SVG stroke on text).
   */
  halo?: { paint: Paint; width: number };
  /**
   * The baseline lands where Chrome puts an SVG `<text>` y: in the group's scaled space (y × scale, before
   * the group's translation) on a 1/64 px grid, cut toward zero. Remotion draws SVG through Chrome's SVG
   * image path, so an SVG label's baseline can round half a pixel off a plain canvas one.
   */
  svg?: boolean;
};

/**
 * One of the scene's images (`Scene.images`), drawn by its id into the rectangle x, y, w, h (stretched to fill
 * it). An id the scene does not list draws nothing; the story checks (shell/checks.ts) fail on one.
 */
export type Image = { type: 'image'; id: string; x: number; y: number; w: number; h: number };

export type Node = Group | Rect | Path | Text | Image;

/**
 * Pixels a scene draws by id (images.ts makes them): a raster built once per story, before frame 0, such as the
 * street map. Each backend acquires every image when it is created and releases it when it is disposed; the
 * decoded pixels live while any backend holds them and are freed with the last one, so a preview and an
 * export share one copy. `width` and `height` are its size in pixels.
 */
export type SceneImage = {
  width: number;
  height: number;
  acquire(): Promise<ImageBitmap>;
  release(): void;
};

/** A story the engine can play: a frame size and rate, a length, and the pure frame function. */
export type Scene = {
  width: number;
  height: number;
  fps: number;
  frames: number;
  /** Ids of the faces (text.ts) the scene draws with. */
  faces: string[];
  /** The images its image nodes draw, by id. */
  images?: Record<string, SceneImage>;
  sceneAt: (frame: number) => Node[];
};

// ---------- path helpers, so stories only ever emit M/L/C/Q/Z ----------

const n1 = (v: number) => (Math.round(v * 100) / 100).toString();

/** A circle as four cubic arcs. */
export function circlePath(cx: number, cy: number, r: number): string {
  const k = 0.5522847498 * r;
  return (
    `M${n1(cx + r)} ${n1(cy)}` +
    `C${n1(cx + r)} ${n1(cy + k)} ${n1(cx + k)} ${n1(cy + r)} ${n1(cx)} ${n1(cy + r)}` +
    `C${n1(cx - k)} ${n1(cy + r)} ${n1(cx - r)} ${n1(cy + k)} ${n1(cx - r)} ${n1(cy)}` +
    `C${n1(cx - r)} ${n1(cy - k)} ${n1(cx - k)} ${n1(cy - r)} ${n1(cx)} ${n1(cy - r)}` +
    `C${n1(cx + k)} ${n1(cy - r)} ${n1(cx + r)} ${n1(cy - k)} ${n1(cx + r)} ${n1(cy)}Z`
  );
}

/** A rounded rectangle outline, for stroked borders. */
export function roundRectPath(x: number, y: number, w: number, h: number, r: number): string {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  const k = r * (1 - 0.5522847498);
  const x1 = x + w;
  const y1 = y + h;
  return (
    `M${n1(x + r)} ${n1(y)}L${n1(x1 - r)} ${n1(y)}C${n1(x1 - k)} ${n1(y)} ${n1(x1)} ${n1(y + k)} ${n1(x1)} ${n1(y + r)}` +
    `L${n1(x1)} ${n1(y1 - r)}C${n1(x1)} ${n1(y1 - k)} ${n1(x1 - k)} ${n1(y1)} ${n1(x1 - r)} ${n1(y1)}` +
    `L${n1(x + r)} ${n1(y1)}C${n1(x + k)} ${n1(y1)} ${n1(x)} ${n1(y1 - k)} ${n1(x)} ${n1(y1 - r)}` +
    `L${n1(x)} ${n1(y + r)}C${n1(x)} ${n1(y + k)} ${n1(x + k)} ${n1(y)} ${n1(x + r)} ${n1(y)}Z`
  );
}

/** A straight line. */
export const linePath = (x0: number, y0: number, x1: number, y1: number) => `M${n1(x0)} ${n1(y0)}L${n1(x1)} ${n1(y1)}`;

/** Every text node in a list, with groups walked; for tests and checks. */
export function textNodes(nodes: Node[], out: Text[] = []): Text[] {
  for (const n of nodes) {
    if (n.type === 'text') out.push(n);
    else if (n.type === 'group') textNodes(n.children, out);
  }
  return out;
}
