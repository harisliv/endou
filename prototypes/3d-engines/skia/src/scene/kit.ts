// Small drawing helpers over the react-native-skia API: colours, easing, seeded noise, text.
import { BlurStyle, PaintStyle, StrokeCap, StrokeJoin, type Skia, type SkCanvas, type SkFont, type SkPaint, type SkTypeface } from './sk';

export const W = 1080;
export const H = 1920;
export const FPS = 30;
export const FRAMES = 15 * FPS;

export type RGB = [number, number, number];
export const rgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as RGB;
export const col = (hex: string, a = 1) => Float32Array.of(...rgb(hex), a);
export const mixHex = (a: string, b: string, t: number) => {
  const x = rgb(a);
  const y = rgb(b);
  return `#${x.map((v, i) => Math.round((v + (y[i] - v) * t) * 255).toString(16).padStart(2, '0')).join('')}`;
};

export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const ramp = (f: number, from: number, to: number) => clamp((f - from) / (to - from));
export const easeOut = (t: number) => 1 - (1 - t) ** 3;
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
/** Seeded, stateless: the same (i, k) gives the same number on every frame and every run. */
export const hash = (i: number, k = 0) => {
  let h = (Math.imul(i + 1, 374761393) + Math.imul(k + 7, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

export type Weight = 'semi' | 'bold' | 'heavy' | 'text';
export type Typefaces = Record<Weight, SkTypeface>;

export type TextStyle = {
  size: number;
  weight?: Weight;
  color?: string;
  alpha?: number;
  align?: 'left' | 'center' | 'right';
  /** Extra space between letters, in em. */
  track?: number;
  /** A soft halo behind the letters, for text over the map. */
  halo?: string;
};

export function createKit(Skia: Skia, faces: Typefaces) {
  const fonts = new Map<string, SkFont>();
  const font = (weight: Weight, size: number) => {
    const key = `${weight}${size}`;
    let f = fonts.get(key);
    if (!f) fonts.set(key, (f = Skia.Font(faces[weight], size)));
    return f;
  };
  const paint = (color: string, alpha = 1): SkPaint => {
    const p = Skia.Paint();
    p.setAntiAlias(true);
    p.setColor(col(color, alpha));
    return p;
  };
  const stroke = (color: string, width: number, alpha = 1): SkPaint => {
    const p = paint(color, alpha);
    p.setStyle(PaintStyle.Stroke);
    p.setStrokeWidth(width);
    p.setStrokeCap(StrokeCap.Round);
    p.setStrokeJoin(StrokeJoin.Round);
    return p;
  };
  const blurs = new Map<number, ReturnType<typeof Skia.MaskFilter.MakeBlur>>();
  const blur = (sigma: number) => {
    let b = blurs.get(sigma);
    if (!b) blurs.set(sigma, (b = Skia.MaskFilter.MakeBlur(BlurStyle.Normal, sigma, true)));
    return b;
  };
  const ink = paint('#ffffff');
  const haloInk = stroke('#000000', 8);

  const measure = (text: string, s: TextStyle) => {
    const f = font(s.weight ?? 'semi', s.size);
    const widths = f.getGlyphWidths(f.getGlyphIDs(text));
    const gap = (s.track ?? 0) * s.size;
    return widths.reduce((a, b) => a + b, 0) + gap * Math.max(0, widths.length - 1);
  };
  /** Draws `text` with its baseline at y; returns its width. */
  const text = (canvas: SkCanvas, str: string, x: number, y: number, s: TextStyle) => {
    const f = font(s.weight ?? 'semi', s.size);
    const ids = f.getGlyphIDs(str);
    const widths = f.getGlyphWidths(ids);
    const gap = (s.track ?? 0) * s.size;
    let pen = 0;
    const pos = widths.map((w) => {
      const p = { x: pen, y: 0 };
      pen += w + gap;
      return p;
    });
    const width = pen - (ids.length ? gap : 0);
    const left = s.align === 'center' ? x - width / 2 : s.align === 'right' ? x - width : x;
    if (s.halo) {
      haloInk.setColor(col(s.halo, 0.75 * (s.alpha ?? 1)));
      haloInk.setStrokeWidth(s.size * 0.24);
      canvas.drawGlyphs(ids, pos, left, y, f, haloInk);
    }
    ink.setColor(col(s.color ?? '#ffffff', s.alpha ?? 1));
    canvas.drawGlyphs(ids, pos, left, y, f, ink);
    return width;
  };
  const rrect = (canvas: SkCanvas, x: number, y: number, w: number, h: number, r: number, p: SkPaint) =>
    canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(x, y, w, h), r, r), p);

  return { Skia, font, paint, stroke, blur, measure, text, rrect };
}
export type Kit = ReturnType<typeof createKit>;
