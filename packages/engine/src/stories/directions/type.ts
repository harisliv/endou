// "Split sheet": type is the hero.
//
// The run is set as a typeset split sheet on a track-blue ground. One white band, the full width of the
// frame, is the kilometre being run: its pace stands in it in numerals as tall as the band allows, every digit
// in its own cell, rolling as the average settles. When the kilometre ends, the band steps down one row and
// the numerals shrink into the sheet above it, changing from blue-on-white to white-on-blue exactly at the
// band's edge. Every pace on the sheet, small or enormous, hangs on one vertical axis: its colon.
// The closing card keeps the axis: 8.44, 43:21 and 5:08 stand under each other on their separators.
//
// WISHES: (engine features wanted and done without)
// - Non-uniform scale on a group (scaleX / scaleY), to stretch numerals like road paint; only uniform scale exists.
// - Clip by glyph outlines (or glyph outlines as path data), to knock type out of type; the band inversion
//   here is two clipped copies of the same text, which only works against a rectangle.
// - Optical side bearings in the metrics (each glyph's left and right bearing), so large numerals can hang
//   flush on a margin without a hand-tuned nudge (NUDGE below).
// - Tabular and lining figure switches (OpenType tnum); the digit cells here are built by hand.
// - An `exclusion` / `difference` blend, for type that inverts over whatever it crosses.

import { DEFAULT_MAX_HR, hrZoneColor } from '@endou/core/hrZones';
import { alpha, mix, themeFor, type Theme } from '@endou/core/story/themes';
import { circlePath, linePath, type Node, type Paint, type Scene } from '../../drawlist';
import { pathAbs } from '../../pathAbs';
import { face, fitLine, glyphRun, measure, textBox } from '../../text';
import { fitRoute, polylinePath, STORY, type RunData } from './_types';

export const meta = {
  slug: 'type',
  name: 'Split sheet',
  concept:
    'The run as a typeset split sheet on track blue: a white band is the kilometre being run, its pace in numerals as tall as the band, digits rolling in their cells; each finished kilometre shrinks into the sheet, and every pace hangs on one axis, its colon.',
};
export const MID_FRAME = 438;
export const FACES = ['anton-400', 'instrument-serif-400-italic', 'archivo-500'];

/** The one theme: a blue running track, white paint, one yellow for the fastest kilometre. */
const THEME: Theme = {
  ...themeFor('run', undefined),
  id: 'type-split-sheet',
  name: 'Split sheet',
  bg: '#2233e6',
  bg2: '#2233e6',
  ink: '#f7f5ee',
  accent: '#ffd426',
  palette: ['#f7f5ee', '#ffd426'],
  pattern: 'plain',
  glow: false,
};

const NUM = 'anton-400';
const WORD = 'instrument-serif-400-italic';
const SMALL = 'archivo-500';

const W = STORY.width;
const SIDE = 72;
const LEFT = SIDE;
const RIGHT = W - SIDE;
/** The sheet: from under the header to just above Instagram's bottom bar. */
const Y0 = 428;
const Y1 = 1608;
/** Size of the numerals in the band, and of the closing card's second and third line. */
const G = 440;
const S2 = 220;
/** The closing card's band. */
const CLOSE_BAND = 470;
/** Anton's digits sit this far (em) inside their advance; taken off so big numerals hang on the margin. */
const NUDGE = 0.02;

/** Frames: the run plays from J0 to J1, then the closing card builds. */
const J0 = 36;
const J1 = 744;
/** The band's step down to the next row, and how long a changed digit takes to roll. */
const STEP = 16;
const ROLL = 6;
/** A new kilometre's numbers hold still this long while they land. */
const HOLD = 36;

const HEART = pathAbs(
  'M12 21s-7.5-4.6-10-9.4C.4 8.4 2.2 4.5 6 4.5c2.2 0 3.6 1.3 6 3.6 2.4-2.3 3.8-3.6 6-3.6 3.8 0 5.6 3.9 4 7.1C19.5 16.4 12 21 12 21z',
);

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const easeOut = (x: number) => 1 - (1 - clamp01(x)) ** 3;
const easeInOut = (x: number) => {
  const u = clamp01(x);
  return u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2;
};
const isDigit = (c: string) => c >= '0' && c <= '9';
const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

/** How one glyph of a number moves: rolling from an old digit, or arriving from below its cell. */
type Motion = { old?: string; p?: number; dir?: number; enter?: number };
/** What a row is painted with: its colour, how strong, and whether heart marks need a disc under them. */
type Ink = { main: string; k: number; disc: boolean; accent: boolean };
type Values = { pace: string; hr: string | null; climb: string | null };

export function scene(data: RunData): Scene {
  const t = THEME;
  const fNum = face(NUM);
  const adv = (c: string) => fNum.advance.get(c) ?? 0;
  const capNum = fNum.capHeight;
  const route = data.route.points;
  const splits = data.splits;
  const N = splits.length;
  const duration = Math.max(1, route[route.length - 1].t);

  // ----- the sheet's geometry -----
  const ROW = N > 1 ? Math.min(72, (Y1 - Y0 - 600) / (N - 1)) : 0;
  const BAND = Y1 - Y0 - (N - 1) * ROW;
  /** Compact rows: numeral size, small numeral size, unit size, baseline from the row's top. */
  const CS = Math.max(30, ROW * 0.667);
  const CI = Math.max(28, ROW * 0.53);
  const CU = Math.max(24, ROW * 0.4);
  const CB = ROW / 2 + (capNum * CS) / 2;
  /** The band: the label line's baseline and the numerals' baseline, from the band's top. */
  const LB = 117;
  const GB = BAND - 72;
  /** The axis every pace hangs on: the middle of the band numerals' colon, one digit in from the margin. */
  const AX = LEFT - NUDGE * G + adv('0') * G + (adv(':') * G) / 2;
  /** The largest size up to `want` at which a number hung on the axis stays between `left` and `right`. */
  const onAxis = (str: string, want: number, left: number, right: number) => {
    const chars = Array.from(str);
    const k = Math.max(
      0,
      chars.findIndex((c) => !isDigit(c)),
    );
    const em = (cs: string[]) => cs.reduce((w, c) => w + adv(isDigit(c) ? '0' : c), 0);
    const before = em(chars.slice(0, k)) + adv(chars[k]) / 2;
    const after = em(chars.slice(k + 1)) + adv(chars[k]) / 2;
    return Math.min(want, (AX - left) / Math.max(0.01, before - NUDGE), (right - AX) / Math.max(0.01, after));
  };
  /** Where the heart-rate column starts. */
  const XH = 548;

  // ----- colours, all from the theme -----
  const OUT: Ink = { main: t.ink, k: 1, disc: true, accent: true };
  const IN: Ink = { main: t.bg, k: 1, disc: false, accent: false };
  const rule = alpha(t.ink, 0.26);

  // ----- small text helpers -----
  /** A unit or a mark set at `x`, in a box that runs from there to the margin (so it shrinks before it leaves). */
  const put = (
    text: string,
    faceId: string,
    size: number,
    fill: Paint,
    x: number,
    y: number,
    align: 'left' | 'right' = 'left',
  ): Node =>
    textBox(text, {
      face: faceId,
      size,
      fill,
      y,
      align,
      left: align === 'left' ? x : Math.min(LEFT, x - 1),
      right: align === 'left' ? Math.max(RIGHT, x + 1) : x,
    });
  const width = (text: string, faceId: string, size: number) => measure(face(faceId), text, size);

  /**
   * A number in Anton with every digit in a cell one "0" wide, so it never shifts as digits change.
   * Anchored on its separator (`sep`: the colon or the point's middle), its left or its right edge.
   */
  function number(
    str: string,
    o: {
      size: number;
      y: number;
      fill: Paint;
      sep?: number;
      left?: number;
      right?: number;
      motion?: (k: number) => Motion;
    },
  ): { nodes: Node[]; left: number; right: number } {
    const chars = Array.from(str);
    const dw = adv('0') * o.size;
    const ws = chars.map((c) => (isDigit(c) ? dw : adv(c) * o.size));
    const total = ws.reduce((a, b) => a + b, 0);
    let x0 = o.left ?? 0;
    if (o.sep !== undefined) {
      const k = chars.findIndex((c) => !isDigit(c));
      x0 = k < 0 ? o.sep - total : o.sep - ws.slice(0, k).reduce((a, b) => a + b, 0) - ws[k] / 2;
    } else if (o.right !== undefined) x0 = o.right - total;
    const capH = capNum * o.size;
    const pad = 0.035 * o.size;
    const travel = capH + 2 * pad;
    const nodes: Node[] = [];
    let x = x0;
    chars.forEach((c, k) => {
      const w = ws[k];
      const glyph = (ch: string, dy: number): Node => ({
        type: 'text',
        text: ch,
        x: x + (w - adv(ch) * o.size) / 2,
        y: o.y + dy,
        size: o.size,
        face: NUM,
        fill: o.fill,
        box: [x - 1, x + w + 1],
      });
      const m = o.motion?.(k) ?? {};
      const clip = { rect: [x - 2, o.y - capH - pad, w + 4, travel] as [number, number, number, number] };
      if (m.enter !== undefined && m.enter < 1) {
        if (m.enter > 0) nodes.push({ type: 'group', clip, children: [glyph(c, (1 - m.enter) * travel)] });
      } else if (m.old !== undefined && (m.p ?? 1) < 1) {
        const e = easeInOut(m.p ?? 1);
        const dir = m.dir ?? 1;
        nodes.push({
          type: 'group',
          clip,
          children: [glyph(m.old, -dir * e * travel), glyph(c, dir * (1 - e) * travel)],
        });
      } else nodes.push(glyph(c, 0));
      x += w;
    });
    return { nodes, left: x0, right: x0 + total };
  }

  /** A heart in a heart-rate zone's colour, centred on (cx, cy); on the blue it sits on a white disc. */
  function heart(cx: number, cy: number, size: number, hr: number, ink: Ink): Node[] {
    const zone = alpha(hrZoneColor(hr, DEFAULT_MAX_HR), ink.k);
    const s = (ink.disc ? size * 0.6 : size * 0.92) / 24;
    const mark: Node = {
      type: 'group',
      x: cx - 12 * s,
      y: cy - 12.6 * s,
      scale: s,
      children: [{ type: 'path', d: HEART, fill: zone }],
    };
    return ink.disc ? [{ type: 'path', d: circlePath(cx, cy, size / 2), fill: alpha(ink.main, ink.k) }, mark] : [mark];
  }

  // ----- the run, frame by frame -----
  const fStart = splits.map((s) => Math.round(J0 + (s.start / duration) * (J1 - J0)));
  const fEnd = splits.map((_, i) => (i < N - 1 ? fStart[i + 1] : J1));
  /** When a kilometre's numbers start to land (the first one during the intro). */
  const landAt = splits.map((_, i) => (i === 0 ? 4 : fStart[i]));
  const official: Values[] = splits.map((s) => ({
    pace: s.paceText.match(/^[\d:]+/)?.[0] ?? '0:00',
    hr: s.avgHr === null ? null : String(Math.round(s.avgHr)),
    climb: s.gain === null ? null : String(s.gain),
  }));
  const names = splits.map((s) => s.label.replace(/^KM\s*/i, ''));
  /** The band's numerals: as large as G, smaller when a pace has more digits than fit beside its unit. */
  const GP = Math.min(...official.map((v) => onAxis(v.pace, G, LEFT, RIGHT - 176)));

  const hrSum = new Float64Array(route.length + 1);
  const hrCount = new Float64Array(route.length + 1);
  const climbSum = new Float64Array(route.length + 1);
  route.forEach((p, i) => {
    hrSum[i + 1] = hrSum[i] + (p.hr ?? 0);
    hrCount[i + 1] = hrCount[i] + (p.hr === null ? 0 : 1);
    const up = data.elevation && i > 0 ? Math.max(0, data.elevation[i].alt - data.elevation[i - 1].alt) : 0;
    climbSum[i + 1] = climbSum[i] + up;
  });
  const clock = (sec: number) => {
    const total = Math.round(sec);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
  };
  /** The route point index at a run time (the last point at or before it), and how far to the next. */
  function pointAt(time: number) {
    let lo = 0;
    let hi = route.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (route[mid].t <= time) lo = mid;
      else hi = mid - 1;
    }
    const next = route[Math.min(lo + 1, route.length - 1)];
    const frac = next.t > route[lo].t ? clamp01((time - route[lo].t) / (next.t - route[lo].t)) : 0;
    return { i: lo, frac };
  }
  const timeAt = (frame: number) => clamp01((frame - J0) / (J1 - J0)) * duration;

  /** A kilometre's numbers so far at a frame: its average pace (s/km) and heart rate, its climb; null at its end. */
  function soFar(s: number, frame: number): { pace: number; hr: number | null; climb: number | null } | null {
    const sp = splits[s];
    if (frame >= fEnd[s] - 2) return null;
    const { i, frac } = pointAt(Math.min(sp.end, Math.max(sp.start, timeAt(frame))));
    const a = route[sp.firstPoint];
    const b = route[Math.min(i + 1, route.length - 1)];
    const dist = route[i].dist + (b.dist - route[i].dist) * frac - a.dist;
    const moving = route[i].moving + (b.moving - route[i].moving) * frac - a.moving;
    if (dist < 80 || moving <= 0) return null;
    const n = hrCount[i + 1] - hrCount[sp.firstPoint];
    const whole = climbSum[sp.lastPoint] - climbSum[sp.firstPoint];
    return {
      pace: (moving / dist) * 1000,
      hr: sp.avgHr === null || n <= 0 ? null : (hrSum[i + 1] - hrSum[sp.firstPoint]) / n,
      climb:
        sp.gain === null
          ? null
          : whole > 0
            ? Math.min(sp.gain, Math.round(((climbSum[i + 1] - climbSum[sp.firstPoint]) / whole) * sp.gain))
            : 0,
    };
  }
  /**
   * What the band prints at each frame. An average that hovers between two whole numbers would roll its last
   * digit back and forth, so a printed number only changes once the average is clearly off it.
   */
  const live: { s: number; v: Values }[] = [];
  let shown = { s: -1, pace: 0, hr: 0 };
  const settle = (was: number, now: number, fresh: boolean) =>
    fresh || Math.abs(now - was) > 0.85 ? Math.round(now) : was;
  for (let f = 0; f < STORY.frames; f++) {
    let s = 0;
    while (s < N - 1 && f >= fStart[s + 1]) s++;
    const raw = soFar(s, Math.min(Math.max(f, landAt[s] + HOLD), Math.max(fEnd[s] - 1, landAt[s])));
    if (!raw) {
      live.push({ s, v: official[s] });
      continue;
    }
    const fresh = shown.s !== s;
    shown = { s, pace: settle(shown.pace, raw.pace, fresh), hr: settle(shown.hr, raw.hr ?? 0, fresh) };
    live.push({
      s,
      v: {
        pace: clock(shown.pace),
        hr: raw.hr === null ? official[s].hr : String(shown.hr),
        climb: raw.climb === null ? null : String(raw.climb),
      },
    });
  }
  /** The fastest whole kilometre among the first `count` finished ones. */
  const fastestOf = (count: number) => {
    let best = -1;
    for (let i = 0; i < count; i++)
      if (splits[i].distance >= 900 && (best < 0 || splits[i].pace < splits[best].pace)) best = i;
    return best;
  };
  const fastestAll = fastestOf(N);

  /** How glyph `k` of one of the live numbers moves at a frame. */
  function liveMotion(frame: number, key: keyof Values, k: number): Motion {
    const s = live[frame].s;
    const since = frame - landAt[s];
    const enter = easeOut((since - 12 - 2 * k) / 11);
    if (enter < 1) return { enter };
    for (let g = frame; g > frame - ROLL && g > 0; g--) {
      if (live[g - 1].s !== s) break;
      const was = live[g - 1].v[key];
      const now = live[g].v[key];
      if (!was || !now || was.length !== now.length) break;
      if (was[k] !== now[k]) return { old: was[k], p: (frame - g + 1) / ROLL, dir: now > was ? 1 : -1 };
    }
    return {};
  }

  // ----- a row of the sheet, anywhere between compact (p = 0) and the band (p = 1) -----
  function row(
    i: number,
    p: number,
    ink: Ink,
    v: Values,
    o: { fastest?: boolean; words?: number; motion?: (key: keyof Values, k: number) => Motion } = {},
  ): Node[] {
    const top = Y0 + i * ROW;
    const a = (strength: number) => alpha(ink.main, strength * ink.k);
    // Words belong to the band: they are gone before a shrinking row is half-way to the sheet.
    const arrive = o.words ?? 1;
    const words = arrive * clamp01((p - 0.55) / 0.45);
    const nodes: Node[] = [];

    // The pace, on the axis.
    const paceSize = lerp(CS, GP, p);
    const paceY = top + lerp(CB, GB, p);
    const paceFill = o.fastest && ink.accent ? alpha(mix(t.accent, ink.main, p), ink.k) : a(1);
    const pace = number(v.pace, {
      size: paceSize,
      y: paceY,
      sep: AX,
      fill: paceFill,
      motion: o.motion && ((k) => o.motion!('pace', k)),
    });
    nodes.push(...pace.nodes);
    if (p > 0.02) nodes.push(put('/km', WORD, lerp(30, 104, p), a(0.85 * words), pace.right + lerp(4, 16, p), paceY));

    // Its name: a plain number on the sheet, "km 5" in the band.
    if (p < 0.98)
      nodes.push(
        textBox(names[i], { face: NUM, size: CS, fill: a(0.62 * (1 - p)), left: LEFT, right: AX - 60, y: top + CB }),
      );
    if (p > 0.02)
      nodes.push(
        textBox(`km ${names[i]}`, {
          face: WORD,
          size: 112,
          fill: a(words),
          left: LEFT,
          right: XH - 30,
          y: top + lerp(CB, LB, p),
        }),
      );

    // Heart rate and climb, in their columns.
    const infoY = top + lerp(CB, LB, p);
    const ns = lerp(CI, 76, p);
    const us = lerp(CU, 46, p);
    if (v.hr) {
      const hs = lerp(CI * 0.86, 62, p);
      nodes.push(...heart(XH + hs / 2, infoY - (capNum * ns) / 2, hs, Number(v.hr), { ...ink, k: ink.k * arrive }));
      const hr = number(v.hr, {
        size: ns,
        y: infoY,
        left: XH + hs + lerp(10, 16, p),
        fill: a(1),
        motion: o.motion && ((k) => o.motion!('hr', k)),
      });
      nodes.push(...hr.nodes);
      if (p > 0.02) nodes.push(put('bpm', WORD, us, a(0.85 * words), hr.right + lerp(5, 9, p), infoY));
    }
    if (v.climb) {
      // The unit keeps its room in the band and gives it up on the sheet, where the column's arrow says it.
      const unitW = (width('m', WORD, us) + lerp(5, 9, p)) * p;
      if (p > 0.02) nodes.push(put('m', WORD, us, a(0.85 * words), RIGHT, infoY, 'right'));
      const climb = number(v.climb, {
        size: ns,
        y: infoY,
        right: RIGHT - unitW,
        fill: a(1),
        motion: o.motion && ((k) => o.motion!('climb', k)),
      });
      nodes.push(
        ...climb.nodes,
        put('↑', NUM, ns * 0.8, a(arrive), climb.left - lerp(7, 12, p), infoY - 0.06 * ns, 'right'),
      );
    }
    return nodes;
  }

  // ----- header: static on every frame -----
  const TITLE_R = 812;
  const titleFit = fitLine(face(WORD), data.title, 124, TITLE_R - LEFT);
  const titleRun = glyphRun(face(WORD), titleFit.text, titleFit.size);
  const TITLE_Y = 338;
  const dateLine = `${titleCase(data.date.weekday)} ${data.date.day} ${titleCase(data.date.month)} ${data.date.year}, ${data.date.time}`;
  const headerStatic: Node[] = [
    textBox(dateLine, { face: WORD, size: 40, fill: alpha(t.ink, 0.86), left: LEFT, right: TITLE_R, y: 228 }),
  ];
  // The device credit: static, never animated.
  if (data.deviceCredit)
    headerStatic.push(
      textBox(data.deviceCredit, { face: SMALL, size: 27, fill: alpha(t.ink, 0.86), left: LEFT, right: 560, y: 390 }),
    );
  if (data.weather) {
    const wind = data.weather.wind.replace(/^WIND/i, 'wind').replace(/KM\/H/i, 'km/h');
    const line = textBox(`${data.weather.temp}, ${wind}`, {
      face: WORD,
      size: 38,
      fill: alpha(t.ink, 0.86),
      left: 600,
      right: RIGHT,
      y: 390,
      align: 'right',
    });
    headerStatic.push(line, {
      type: 'group',
      x: line.x - 50,
      y: 390 - 33,
      scale: 38 / 256,
      children: [{ type: 'path', d: data.weather.icon, fill: alpha(t.ink, 0.86) }],
    });
  }
  /** The title: its letters land one by one in the first second, then it is one line. */
  function title(frame: number): Node[] {
    if (frame >= 2 * titleRun.glyphs.length + 14) {
      return [
        {
          type: 'text',
          text: titleFit.text,
          x: LEFT,
          y: TITLE_Y,
          size: titleFit.size,
          face: WORD,
          fill: t.ink,
          box: [LEFT, TITLE_R],
        },
      ];
    }
    const nodes: Node[] = [];
    titleRun.glyphs.forEach((g, k) => {
      const q = easeOut((frame - 2 * k) / 12);
      if (q <= 0 || g === ' ') return;
      nodes.push({
        type: 'text',
        text: g,
        x: LEFT + titleRun.xs[k],
        y: TITLE_Y + (1 - q) * 46,
        size: titleFit.size,
        face: WORD,
        fill: alpha(t.ink, q),
        box: [LEFT, TITLE_R],
      });
    });
    return nodes;
  }

  // ----- the route: a small supporting line beside the title, whole, at one scale -----
  const pts = fitRoute(data.route, { x: 846, y: 186, w: 162, h: 162 }, 6);
  const wholeRoute = polylinePath(pts);
  const fastestStretch =
    fastestAll >= 0
      ? polylinePath(pts, splits[fastestAll].firstPoint, Math.min(pts.length, splits[fastestAll].lastPoint + 1))
      : '';
  function routeMark(frame: number): Node[] {
    if (frame >= J1) {
      const nodes: Node[] = [{ type: 'path', d: wholeRoute, stroke: t.ink, width: 5, cap: 'round', join: 'round' }];
      const q = easeOut((frame - J1 - 86) / 20);
      if (fastestStretch && q > 0)
        nodes.push({
          type: 'path',
          d: fastestStretch,
          stroke: alpha(t.accent, q),
          width: 8,
          cap: 'round',
          join: 'round',
        });
      return nodes;
    }
    const { i, frac } = pointAt(timeAt(frame));
    const b = pts[Math.min(i + 1, pts.length - 1)];
    return [
      { type: 'path', d: wholeRoute, stroke: alpha(t.ink, 0.3), width: 4, cap: 'round', join: 'round' },
      { type: 'path', d: polylinePath(pts, 0, i + 1, frac), stroke: t.ink, width: 5, cap: 'round', join: 'round' },
      {
        type: 'path',
        d: circlePath(pts[i][0] + (b[0] - pts[i][0]) * frac, pts[i][1] + (b[1] - pts[i][1]) * frac, 10),
        fill: t.accent,
      },
    ];
  }

  // ----- the sheet while the run plays (and as it clears for the closing card) -----
  function sheet(frame: number, clear: number): Node[] {
    const { s } = live[frame];
    const step = s === 0 ? 1 : easeInOut((frame - fStart[s]) / STEP);
    const bandTop = Y0 + (s - 1 + step) * ROW;
    const k = 1 - clear;
    const nodes: Node[] = [];
    const fastest = fastestOf(step < 1 ? s - 1 : s);

    // Rules and the kilometres still to come (the band covers what it has reached).
    for (let j = 0; j <= N; j++) {
      const y = j <= s ? Y0 + j * ROW : Y0 + (j - 1) * ROW + BAND;
      if (j <= s && y > bandTop) continue;
      nodes.push({ type: 'path', d: linePath(LEFT, y, RIGHT, y), stroke: alpha(t.ink, 0.26 * k), width: 2 });
    }
    for (let j = s + (step < 1 ? 0 : 1); j < N; j++) {
      nodes.push(
        textBox(names[j], {
          face: NUM,
          size: CS,
          fill: alpha(t.ink, 0.4 * k),
          left: LEFT,
          right: AX - 60,
          y: Y0 + (j - 1) * ROW + BAND + CB,
        }),
      );
    }
    // Finished kilometres.
    const done = step < 1 ? s - 1 : s;
    for (let i = 0; i < done; i++) nodes.push(...row(i, 0, { ...OUT, k }, official[i], { fastest: i === fastest }));
    return nodes;
  }

  function band(frame: number, top: number, height: number, clear: number): Node[] {
    const { s, v } = live[frame];
    const step = s === 0 ? 1 : easeInOut((frame - fStart[s]) / STEP);
    const nodes: Node[] = [{ type: 'rect', x: 0, y: top, w: W, h: height, fill: t.ink }];
    // The kilometre just finished shrinks into its row: white on the blue above the band, blue inside it.
    if (step < 1) {
      const p = 1 - step;
      const fastest = fastestOf(s) === s - 1;
      nodes.push(
        { type: 'group', clip: { rect: [0, 0, W, top] }, children: row(s - 1, p, OUT, official[s - 1], { fastest }) },
        { type: 'group', clip: { rect: [0, top, W, height] }, children: row(s - 1, p, IN, official[s - 1]) },
      );
    }
    // The kilometre being run, and how much of it is done: a rule along the band's foot.
    const since = frame - landAt[s];
    if (clear <= 0) {
      const done = clamp01((timeAt(frame) - splits[s].start) / Math.max(1, splits[s].end - splits[s].start));
      const y = top + height - 32;
      nodes.push({ type: 'path', d: linePath(LEFT, y, RIGHT, y), stroke: alpha(t.bg, 0.16), width: 5 });
      if (done > 0)
        nodes.push({ type: 'path', d: linePath(LEFT, y, LEFT + (RIGHT - LEFT) * done, y), stroke: t.bg, width: 5 });
    }
    const words = easeOut((since - 12) / 12) * (1 - clear);
    if (clear < 1) {
      nodes.push({
        type: 'group',
        clip: { rect: [0, top, W, height] },
        children: row(s, 1, { ...IN, k: 1 - clear }, v, {
          words: clear > 0 ? 1 : words / Math.max(0.001, 1 - clear),
          motion: clear > 0 ? undefined : (key, k) => liveMotion(frame, key, k),
        }),
      });
    }
    return nodes;
  }

  // ----- the closing card -----
  const dist = data.text.distance;
  const paceT = data.text.pace;
  const closeTop = Y0;
  const closeBase = closeTop + CLOSE_BAND - 46;
  const line2 = closeTop + CLOSE_BAND + 64 + capNum * S2;
  const line3 = line2 + 54 + capNum * S2;
  const stripTop = line3 + 58;
  const GD = onAxis(dist.value, G, LEFT, RIGHT - 176);
  const cellW = (RIGHT - LEFT) / N;
  const stripSize = Math.min(46, cellW * 0.44);

  function closing(c: number): Node[] {
    const nodes: Node[] = [];
    /** Glyph `k` of a number that starts to land at `at`. */
    const land =
      (at: number, gap = 3) =>
      (k: number): Motion => ({ enter: easeOut((c - at - gap * k) / 13) });
    const fade = (at: number, len = 14) => easeOut((c - at) / len);

    // Distance, in the band.
    const d = number(dist.value, { size: GD, y: closeBase, sep: AX, fill: t.bg, motion: land(22) });
    nodes.push(...d.nodes, put(dist.unit, WORD, 136, alpha(t.bg, fade(36)), d.right + 12, closeBase));

    // Time and pace, on the same axis; heart rate and climb to their right, on the same baselines.
    const time = number(data.text.moving, {
      size: onAxis(data.text.moving, S2, LEFT, 624),
      y: line2,
      sep: AX,
      fill: t.ink,
      motion: land(38),
    });
    const pace = number(paceT.value, {
      size: onAxis(paceT.value, S2, LEFT, 600),
      y: line3,
      sep: AX,
      fill: t.ink,
      motion: land(48),
    });
    nodes.push(
      ...time.nodes,
      ...pace.nodes,
      put(paceT.unit, WORD, 72, alpha(t.ink, 0.86 * fade(60)), pace.right + 10, line3),
    );
    const side = 118;
    const sideUnit = 58;
    if (data.totals.avgHr !== null) {
      const unitW = width('bpm', WORD, sideUnit);
      const hr = number(String(data.totals.avgHr), {
        size: side,
        y: line2,
        right: RIGHT - unitW - 10,
        fill: t.ink,
        motion: land(46),
      });
      nodes.push(...hr.nodes, put('bpm', WORD, sideUnit, alpha(t.ink, 0.86 * fade(58)), RIGHT, line2, 'right'));
      nodes.push(
        ...heart(hr.left - 14 - 36, line2 - (capNum * side) / 2, 72, data.totals.avgHr, { ...OUT, k: fade(52) }),
      );
    }
    if (data.totals.gain !== null) {
      const unitW = width('m', WORD, sideUnit);
      const gain = number(String(data.totals.gain), {
        size: side,
        y: line3,
        right: RIGHT - unitW - 10,
        fill: t.ink,
        motion: land(56),
      });
      nodes.push(...gain.nodes, put('m', WORD, sideUnit, alpha(t.ink, 0.86 * fade(68)), RIGHT, line3, 'right'));
      nodes.push(put('↑', NUM, side * 0.8, alpha(t.ink, fade(62)), gain.left - 16, line3 - 0.06 * side, 'right'));
    }

    // Every kilometre in one strip, the fastest in yellow.
    nodes.push({
      type: 'path',
      d: linePath(LEFT, stripTop, LEFT + (RIGHT - LEFT) * easeOut((c - 66) / 24), stripTop),
      stroke: rule,
      width: 2,
    });
    splits.forEach((_, i) => {
      const q = fade(70 + 2 * i, 12);
      if (q <= 0) return;
      const x = LEFT + i * cellW;
      nodes.push(
        textBox(names[i], {
          face: WORD,
          size: 32,
          fill: alpha(t.ink, 0.8 * q),
          left: x,
          right: x + cellW - 8,
          y: stripTop + 46,
        }),
        textBox(official[i].pace, {
          face: NUM,
          size: stripSize,
          fill: alpha(i === fastestAll ? t.accent : t.ink, q),
          left: x,
          right: x + cellW - 8,
          y: stripTop + 46 + 18 + capNum * stripSize,
        }),
      );
    });
    return nodes;
  }
  // The closing credit: static, full strength, never animated.
  const closingCredit = textBox(data.closingCredit, {
    face: SMALL,
    size: 27,
    fill: alpha(t.ink, 0.86),
    left: LEFT,
    right: RIGHT,
    y: STORY.height - 296,
  });

  return {
    ...STORY,
    faces: [...FACES],
    sceneAt(frame) {
      const nodes: Node[] = [{ type: 'rect', x: 0, y: 0, w: W, h: STORY.height, fill: t.bg }];
      const c = frame - J1;
      if (c < 0) {
        const { s } = live[frame];
        const step = s === 0 ? 1 : easeInOut((frame - fStart[s]) / STEP);
        nodes.push(...sheet(frame, 0), ...band(frame, Y0 + (s - 1 + step) * ROW, BAND, 0));
      } else {
        const clear = easeOut(c / 14);
        const move = easeInOut((c - 6) / 26);
        if (clear < 1) nodes.push(...sheet(J1 - 1, clear));
        nodes.push(...band(J1 - 1, lerp(Y0 + (N - 1) * ROW, closeTop, move), lerp(BAND, CLOSE_BAND, move), clear));
        nodes.push(...closing(c));
        if (c >= 26) nodes.push(closingCredit);
      }
      nodes.push(...headerStatic, ...title(frame), ...routeMark(frame));
      return nodes;
    },
  };
}
