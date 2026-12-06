// Everything flat: title, credits, leg tags, place names, weather, totals and lightning bolts, drawn
// on a 2D canvas over the 3D frame. Also a pure function of the frame.

import { formatClock, formatDistance } from '../../../../packages/core/src/story/format';
import { nameCaps } from '../../../../packages/core/src/story/mapNames';
import type { View } from '../../../../packages/core/src/story/scenes/perspective';
import { wireLabels, type Rect } from '../../../../packages/core/src/story/wire';
import { garminCredit, movingAt } from '../../../../packages/core/src/model';
import { SKY_LABEL, weatherText } from '../../../../packages/core/src/weather';
import { WEATHER_ICONS, weatherIcon } from '../../../../packages/core/src/weatherIcons';
import { sportGlyph, type SportIconName } from '../../../../packages/core/src/sportIcons';
import {
  activity,
  areaName,
  CARD_FROM,
  cardProgress,
  clamp01,
  COLORS,
  ease,
  easeOut,
  FRAMES,
  H,
  legHead,
  legs,
  legStats,
  model,
  NAMES,
  sketch,
  storyView,
  toScreen,
  W,
  windToward,
  type Options,
  type StoryLeg,
} from './data';
import { seeded } from './random';

const DISPLAY = '"Barlow Condensed", sans-serif';
const TEXT = '"Inter Variable", sans-serif';

export const loadFonts = () =>
  Promise.all(
    [`600 40px ${DISPLAY}`, `700 40px ${DISPLAY}`, `500 40px ${TEXT}`, `700 40px ${TEXT}`].map((f) =>
      document.fonts.load(f, 'Aa 0123 Αθήνα Πειραιάς'),
    ),
  );

type Ctx = CanvasRenderingContext2D;
type TextStyle = { size: number; weight?: number; font?: string; color?: string; align?: CanvasTextAlign; spacing?: number; shadow?: number };

function text(g: Ctx, value: string, x: number, y: number, s: TextStyle) {
  g.font = `${s.weight ?? 500} ${s.size}px ${s.font ?? TEXT}`;
  g.textAlign = s.align ?? 'left';
  g.letterSpacing = `${s.spacing ?? 0}px`;
  g.fillStyle = s.color ?? '#fff';
  const shadow = s.shadow ?? 1;
  g.shadowColor = `rgba(3,8,20,${0.75 * shadow})`;
  g.shadowBlur = 14 * shadow;
  g.shadowOffsetY = 2 * shadow;
  g.fillText(value, x, y);
  g.shadowColor = 'transparent';
  g.letterSpacing = '0px';
}

function width(g: Ctx, value: string, size: number, weight: number, font: string, spacing = 0) {
  g.font = `${weight} ${size}px ${font}`;
  g.letterSpacing = `${spacing}px`;
  const w = g.measureText(value).width;
  g.letterSpacing = '0px';
  return w;
}

function panel(g: Ctx, x: number, y: number, w: number, h: number, r: number, alpha = 0.62) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fillStyle = `rgba(6,12,26,${alpha})`;
  g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.16)';
  g.lineWidth = 1.5;
  g.stroke();
}

function sport(g: Ctx, kind: string, x: number, y: number, size: number, color: string) {
  const glyph = sportGlyph(kind as SportIconName);
  g.save();
  g.translate(x, y);
  g.scale(size / 256, size / 256);
  g.translate(glyph.x, glyph.y);
  g.scale(glyph.scale, glyph.scale);
  for (const mark of glyph.marks) {
    const path = new Path2D(mark.d);
    if (mark.kind === 'line') {
      g.strokeStyle = color;
      g.lineWidth = 16;
      g.lineCap = g.lineJoin = 'round';
      g.stroke(path);
    } else {
      g.fillStyle = color;
      g.fill(path);
    }
  }
  g.restore();
}

/** Where each sport's tag sits while the route plays, and the point of its leg the leader runs to. */
const TAGS: Record<string, { x: number; y: number; anchor: number }> = {
  swim: { x: 712, y: 1318, anchor: 0.5 },
  bike: { x: 52, y: 548, anchor: 0.5 },
  run: { x: 712, y: 548, anchor: 0.5 },
};
const TAG_W = 316;
const TAG_H = 142;

export function createHud(options: Options) {
  const { weather, condition } = options;
  const wx = weatherText(weather);
  const credit = garminCredit(activity.source);
  const date = new Date(activity.startTime)
    .toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Athens' })
    .toUpperCase();
  const toward = windToward(weather);

  // Names, once: where the closing turntable angle shows them, clear of where the tags sit.
  const avoid: Rect[] = [
    ...Object.values(TAGS).map((t) => ({ x0: t.x, y0: t.y, x1: t.x + TAG_W, y1: t.y + TAG_H })),
    { x0: 0, y0: 0, x1: W, y1: 520 },
    { x0: 870, y0: 1190, x1: W, y1: 1310 },
    { x0: 0, y0: 1450, x1: W, y1: H },
  ];
  const names = wireLabels(model, sketch, areaName, storyView(CARD_FROM), { x: 40, y: 500, w: W - 80, h: 960 }, avoid, NAMES);

  function mapNames(g: Ctx, v: View, frame: number) {
    const shown = ease((frame - 12) / 30) * (1 - cardProgress(frame));
    if (shown <= 0) return;
    g.save();
    g.globalAlpha = 0.85 * shown;
    for (const n of names) {
      const [x, y] = toScreen(v, [n.at[0], n.at[1], 0]);
      g.fillStyle = 'rgba(255,255,255,0.9)';
      g.beginPath();
      g.arc(x, y, 3.5, 0, Math.PI * 2);
      g.fill();
      text(g, nameCaps(n.text), x, y - 14, { size: 23, weight: 600, align: 'center', spacing: 4, color: n.kind === 'water' ? '#a8ddff' : '#e3edfb' });
    }
    g.restore();
  }

  function title(g: Ctx, frame: number) {
    const k = easeOut(frame / 18);
    g.save();
    g.globalAlpha = k;
    g.translate(0, (1 - k) * 30);
    text(g, date, 68, 182, { size: 28, weight: 700, spacing: 7, color: '#d8e8ff' });
    text(g, `${areaName.toUpperCase()}`, 64, 286, { size: 118, weight: 700, font: DISPLAY });
    text(g, 'TRIATHLON', 66, 376, { size: 92, weight: 600, font: DISPLAY, spacing: 6, color: '#ffffffd9' });
    g.restore();
    // Garmin's credit, under the title on every frame.
    if (credit) text(g, credit, 68, 432, { size: 30, weight: 600 });
  }

  function anchorOf(l: StoryLeg, share: number) {
    return l.path[Math.min(l.path.length - 1, Math.floor(l.path.length * share))].p;
  }
  // The bike's tag hangs from its westernmost point, the side the tag is on.
  const bikeLeg = legs.find((l) => l.leg.kind === 'bike')!;
  const bikeAnchor = bikeLeg.path.reduce((best, q) => (q.p[0] - q.p[1] < best.p[0] - best.p[1] ? q : best)).p;

  function legTags(g: Ctx, v: View, frame: number) {
    const leaving = 1 - ease((frame - CARD_FROM + 6) / 16);
    if (leaving <= 0) return;
    for (const l of legs) {
      const tag = TAGS[l.leg.kind];
      if (!tag) continue;
      const k = clamp01((frame - l.to + 4) / 14);
      if (k <= 0) continue;
      const stats = legStats(l.leg);
      const [ax, ay] = toScreen(v, l.leg.kind === 'bike' ? bikeAnchor : anchorOf(l, tag.anchor));
      const pop = 1 + Math.sin(k * Math.PI) * 0.05;
      g.save();
      g.globalAlpha = easeOut(k) * leaving;
      // Leader line from the nearest edge of the tag to the route.
      const px = Math.max(tag.x + 30, Math.min(tag.x + TAG_W - 30, ax));
      const py = ay > tag.y + TAG_H / 2 ? tag.y + TAG_H : tag.y;
      g.strokeStyle = l.color;
      g.lineWidth = 2.5;
      g.beginPath();
      g.moveTo(px, py);
      g.lineTo(px + (ax - px) * easeOut(k), py + (ay - py) * easeOut(k));
      g.stroke();
      g.fillStyle = l.color;
      g.beginPath();
      g.arc(ax, ay, 7 * easeOut(k), 0, Math.PI * 2);
      g.fill();
      g.translate(tag.x + TAG_W / 2, tag.y + TAG_H / 2 + (1 - easeOut(k)) * 24);
      g.scale(pop, pop);
      g.translate(-TAG_W / 2, -TAG_H / 2);
      panel(g, 0, 0, TAG_W, TAG_H, 22, 0.7);
      g.fillStyle = l.color;
      g.beginPath();
      g.roundRect(0, 18, 6, TAG_H - 36, 3);
      g.fill();
      sport(g, l.leg.kind, 24, 18, 46, l.color);
      text(g, stats.distance, 84, 58, { size: 50, weight: 700, font: DISPLAY, shadow: 0 });
      text(g, stats.time, 26, 119, { size: 42, weight: 600, font: DISPLAY, color: l.color, shadow: 0 });
      text(g, stats.pace, TAG_W - 22, 117, { size: 29, weight: 600, align: 'right', color: '#dbe6f8', shadow: 0 });
      g.restore();
    }

    // Transitions share one tag under the place where both happened.
    const transitions = legs.filter((l) => l.leg.kind === 'transition' && frame >= l.from);
    if (transitions.length) {
      const k = clamp01((frame - transitions[0].from) / 12);
      const w = 164;
      const x = 1044 - w;
      const y = 1196;
      const points = transitions.map((l) => toScreen(v, [l.path[0].p[0], l.path[0].p[1], 0]));
      const ax = points.reduce((n, p) => n + p[0], 0) / points.length;
      const ay = points.reduce((n, p) => n + p[1], 0) / points.length;
      g.save();
      g.globalAlpha = easeOut(k) * leaving;
      g.strokeStyle = 'rgba(255,255,255,0.75)';
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(x + w / 2, y);
      g.lineTo(ax + 6, ay + 10);
      g.stroke();
      panel(g, x, y, w, 20 + transitions.length * 42, 22, 0.72);
      transitions.forEach((l, i) => {
        text(g, l.leg.label, x + 22, y + 42 + i * 42, { size: 27, weight: 700, color: '#b9cdec', shadow: 0 });
        text(g, legStats(l.leg).time, x + w - 22, y + 42 + i * 42, { size: 27, weight: 700, align: 'right', shadow: 0 });
      });
      g.restore();
    }
  }

  /** The clock and distance under the route while it draws. */
  function readout(g: Ctx, frame: number) {
    const shown = ease((frame - 30) / 12) * (1 - ease((frame - CARD_FROM + 8) / 14));
    if (shown <= 0) return;
    const current = [...legs].reverse().find((l) => frame >= l.from) ?? legs[0];
    const head = legHead(current, frame);
    const t = current.leg.start + (current.leg.end - current.leg.start) * head;
    const point = current.path[Math.round(head * (current.path.length - 1))];
    const metres = activity.points[point?.i ?? 0]?.dist ?? 0;
    const d = formatDistance(metres);
    g.save();
    g.globalAlpha = shown;
    const name = current.leg.kind === 'transition' ? `TRANSITION ${current.leg.label.slice(1)}` : current.leg.label;
    g.fillStyle = current.color;
    g.beginPath();
    g.roundRect(68, 1486, 54, 7, 3.5);
    g.fill();
    text(g, name, 68, 1540, { size: 34, weight: 700, spacing: 6 });
    text(g, formatClock(movingAt(activity, t), true), 1012, 1544, { size: 76, weight: 700, font: DISPLAY, align: 'right' });
    text(g, `${d.value} ${d.unit}`, 690, 1544, { size: 48, weight: 600, font: DISPLAY, align: 'right', color: '#cfe0fa' });
    g.restore();
  }

  /** Which way the wind crosses the screen, from the map's direction and the turntable's angle. */
  function compass(g: Ctx, v: View, frame: number, x: number, y: number, r: number) {
    const angleOf = (dir: [number, number]) => {
      const [x0, y0] = toScreen(v, [0, 0, 0]);
      const [x1, y1] = toScreen(v, [dir[0] * 40, dir[1] * 40, 0]);
      return Math.atan2(y1 - y0, x1 - x0);
    };
    g.save();
    g.translate(x, y);
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.fillStyle = 'rgba(6,12,26,0.6)';
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.35)';
    g.lineWidth = 2;
    g.stroke();
    const north = angleOf([0, 1]);
    if (r > 40) text(g, 'N', Math.cos(north) * (r - 17), Math.sin(north) * (r - 17) + 8, { size: 22, weight: 700, align: 'center', shadow: 0 });
    g.rotate(angleOf(toward));
    g.scale(Math.min(1, r / 60), Math.min(1, r / 60));
    // Chevrons running downwind.
    for (let i = 0; i < 3; i++) {
      const p = ((frame / 30) * 0.9 + i / 3) % 1;
      const cx = (-0.55 + p * 1.1) * Math.max(r, 60);
      g.globalAlpha = Math.sin(p * Math.PI);
      g.strokeStyle = '#7fe9ff';
      g.lineWidth = 7;
      g.lineCap = g.lineJoin = 'round';
      g.beginPath();
      g.moveTo(cx - 9, -16);
      g.lineTo(cx + 8, 0);
      g.lineTo(cx - 9, 16);
      g.stroke();
    }
    g.restore();
  }

  function weatherPanel(g: Ctx, v: View, frame: number) {
    const shown = ease((frame - 8) / 18) * (1 - ease((frame - CARD_FROM + 8) / 14));
    if (shown <= 0) return;
    g.save();
    g.globalAlpha = shown;
    panel(g, 48, 1590, 984, 196, 34, 0.6);
    g.save();
    g.translate(78, 1636);
    g.scale(104 / 256, 104 / 256);
    g.fillStyle = condition === 'clear' && !options.night ? '#ffd166' : '#dcecff';
    g.fill(new Path2D(WEATHER_ICONS[weatherIcon(weather)]));
    g.restore();
    text(g, wx.temp, 212, 1724, { size: 108, weight: 700, font: DISPLAY, shadow: 0 });
    const x = 212 + width(g, wx.temp, 108, 700, DISPLAY) + 40;
    text(g, wx.wind, x, 1677, { size: 33, weight: 700, shadow: 0 });
    text(g, `${SKY_LABEL[weather.sky].toUpperCase()}${weather.night ? ' NIGHT' : ''}`, x, 1728, { size: 26, weight: 600, spacing: 3, color: '#b9cdec', shadow: 0 });
    if (weather.windFrom !== null) compass(g, v, frame, 938, 1688, 68);
    g.restore();
  }

  function totals(g: Ctx, v: View, frame: number) {
    const k = cardProgress(frame);
    if (k <= 0) return;
    const rise = (delay: number) => easeOut((frame - CARD_FROM - delay) / 18);
    g.save();
    g.globalAlpha = rise(8);
    g.translate(0, (1 - rise(8)) * 80);
    panel(g, 48, 1070, 984, 640, 40, 0.76);
    const count = ease((frame - CARD_FROM - 10) / 30);
    const total = formatDistance(activity.distance);
    text(g, 'TOTAL TIME', 92, 1132, { size: 25, weight: 700, spacing: 5, color: '#9fb6da', shadow: 0 });
    text(g, formatClock(activity.moving * count, true), 88, 1252, { size: 138, weight: 700, font: DISPLAY, shadow: 0 });
    text(g, 'DISTANCE', 988, 1132, { size: 25, weight: 700, spacing: 5, color: '#9fb6da', align: 'right', shadow: 0 });
    text(g, `${(activity.distance * count / 1000).toFixed(1)} ${total.unit}`, 988, 1252, { size: 92, weight: 700, font: DISPLAY, align: 'right', shadow: 0 });

    // The race as one bar, each leg its share of the time.
    let at = 92;
    for (const l of legs) {
      const w = Math.max(6, (896 * l.leg.moving) / activity.moving);
      g.fillStyle = l.color;
      g.globalAlpha = rise(8) * (l.leg.kind === 'transition' ? 0.75 : 1);
      g.fillRect(at, 1282, Math.max(2, w * count - 3), 12);
      at += w;
    }
    g.globalAlpha = rise(8);

    let y = 1350;
    legs.forEach((l, i) => {
      const r = rise(14 + i * 3);
      const small = l.leg.kind === 'transition';
      const stats = legStats(l.leg);
      g.save();
      g.globalAlpha = rise(8) * r;
      g.translate((1 - r) * 40, 0);
      if (small) {
        g.fillStyle = '#ffffff';
        g.beginPath();
        g.arc(116, y - 11, 6, 0, Math.PI * 2);
        g.fill();
      } else sport(g, l.leg.kind, 92, y - 36, 48, l.color);
      text(g, l.leg.label, 164, y, { size: small ? 27 : 33, weight: 700, spacing: 3, color: small ? '#9fb6da' : '#fff', shadow: 0 });
      text(g, stats.distance, 470, y + 2, { size: 44, weight: 600, font: DISPLAY, align: 'right', shadow: 0 });
      text(g, stats.time, 680, y + 2, { size: small ? 38 : 46, weight: 700, font: DISPLAY, align: 'right', color: small ? '#cbd9ef' : l.color, shadow: 0 });
      text(g, stats.pace, 988, y, { size: 30, weight: 600, align: 'right', color: '#cbd9ef', shadow: 0 });
      g.restore();
      y += 60;
    });

    g.fillStyle = 'rgba(255,255,255,0.16)';
    g.fillRect(92, 1624, 896, 1.5);
    g.save();
    g.translate(92, 1650);
    g.scale(44 / 256, 44 / 256);
    g.fillStyle = '#dcecff';
    g.fill(new Path2D(WEATHER_ICONS[weatherIcon(weather)]));
    g.restore();
    text(g, `${wx.temp}  ·  ${wx.wind}  ·  ${SKY_LABEL[weather.sky].toUpperCase()}`, 152, 1683, { size: 28, weight: 600, shadow: 0 });
    if (weather.windFrom !== null) compass(g, v, frame, 960, 1673, 30);
    g.restore();

    g.save();
    g.globalAlpha = rise(16);
    text(g, 'Made with endou · Powered by Strava', W / 2, 1768, { size: 34, weight: 700, align: 'center' });
    text(g, 'Weather by Open-Meteo', W / 2, 1814, { size: 28, weight: 600, align: 'center', color: '#e1ecff' });
    g.restore();
  }

  return {
    draw(g: Ctx, frame: number, flash: number) {
      const v = storyView(frame);
      if (flash > 0.08) bolt(g, frame, flash);
      // Scrims, so text reads on any sky.
      // A soft shade behind the title only, so the sun and the sky stay bright.
      const top = g.createRadialGradient(220, 300, 60, 220, 300, 560);
      top.addColorStop(0, 'rgba(3,9,24,0.42)');
      top.addColorStop(1, 'rgba(3,9,24,0)');
      g.fillStyle = top;
      g.fillRect(0, 0, 800, 870);
      const bottom = g.createLinearGradient(0, 1500, 0, H);
      bottom.addColorStop(0, 'rgba(3,9,24,0)');
      bottom.addColorStop(1, 'rgba(3,9,24,0.6)');
      g.fillStyle = bottom;
      g.fillRect(0, 1500, W, H - 1500);

      mapNames(g, v, frame);
      legTags(g, v, frame);
      readout(g, frame);
      weatherPanel(g, v, frame);
      totals(g, v, frame);
      title(g, frame);
      text(g, '© OpenStreetMap', W / 2, 1874, { size: 26, weight: 500, align: 'center', color: '#dbe6f6' });
    },
    frames: FRAMES,
    colors: COLORS,
  };
}

// ---- lightning ----

const STRIKES = [46, 150, 214, 318, 395];

/** Lightning at a frame: two quick pulses after each strike. */
export function flashAt(frame: number): number {
  let f = 0;
  for (const s of STRIKES) {
    const d = frame - s;
    if (d < 0 || d > 20) continue;
    f = Math.max(f, Math.exp(-d / 2.5), d >= 6 ? 0.8 * Math.exp(-(d - 6) / 3.5) : 0);
  }
  return f;
}

/** A forked bolt in the sky, its shape seeded by the strike. */
function bolt(g: Ctx, frame: number, flash: number) {
  const strike = [...STRIKES].reverse().find((s) => s <= frame)!;
  const rnd = seeded(strike * 131);
  const x = 620 + rnd() * 380;
  const line = (x0: number, y0: number, steps: number, wide: number) => {
    g.beginPath();
    g.moveTo(x0, y0);
    let px = x0;
    let py = y0;
    for (let i = 0; i < steps; i++) {
      px += (rnd() - 0.5) * 70;
      py += 24 + rnd() * 30;
      g.lineTo(px, py);
      if (wide > 3 && i % 4 === 2) {
        g.stroke();
        const keep: [number, number] = [px, py];
        line(px, py, 4, 2);
        g.lineWidth = wide;
        g.beginPath();
        g.moveTo(...keep);
      }
    }
    g.lineWidth = wide;
    g.stroke();
  };
  g.save();
  g.globalAlpha = Math.min(1, flash * 1.3);
  g.strokeStyle = '#f2eeff';
  g.shadowColor = '#9d8bff';
  g.shadowBlur = 36;
  g.lineJoin = 'round';
  g.lineWidth = 5;
  line(x, -20, 14, 5);
  g.restore();
}
