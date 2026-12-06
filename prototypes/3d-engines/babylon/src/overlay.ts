// Text and flat graphics over the 3D frame, drawn with Canvas 2D. Placement uses core's projection, the same
// camera the Babylon scene uses.

import {
  H,
  OUTRO,
  W,
  activity,
  areaName,
  easeInOut,
  easeOut,
  labels,
  legs,
  model,
  progress,
  screen,
  tags,
  totals,
  viewFor,
  windVector,
  clamp,
  type Conditions,
  type LegInfo,
} from './data';
import { garminCredit } from '../../../../packages/core/src/model';
import { compassPoint, OPEN_METEO_CREDIT, SKY_LABEL, weatherText } from '../../../../packages/core/src/weather';
import { WEATHER_ICONS, weatherIcon } from '../../../../packages/core/src/weatherIcons';
import { ICON_STROKE, sportGlyph } from '../../../../packages/core/src/sportIcons';
import { project } from '../../../../packages/core/src/story/scenes/perspective';
import { nameCaps } from '../../../../packages/core/src/story/mapNames';
import { formatClock } from '../../../../packages/core/src/story/format';

const DISPLAY = "'Barlow Condensed', sans-serif";
const BODY = "Inter, system-ui, sans-serif";

export const FONT_SAMPLES = [
  `700 80px ${DISPLAY}`,
  `600 40px ${DISPLAY}`,
  `500 24px ${BODY}`,
  `600 24px ${BODY}`,
  `700 24px ${BODY}`,
];

type Ctx = CanvasRenderingContext2D;

function text(ctx: Ctx, s: string, x: number, y: number, font: string, fill: string, align: CanvasTextAlign = 'left', spacing = 0) {
  ctx.font = font;
  ctx.fillStyle = fill;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.letterSpacing = `${spacing}px`;
  ctx.fillText(s, x, y);
  const w = ctx.measureText(s).width;
  ctx.letterSpacing = '0px';
  return w;
}

function shadowed(ctx: Ctx, draw: () => void, blur = 16, a = 0.55) {
  ctx.save();
  ctx.shadowColor = `rgba(3,10,20,${a})`;
  ctx.shadowBlur = blur;
  ctx.shadowOffsetY = 2;
  draw();
  ctx.restore();
}

function sportIcon(ctx: Ctx, kind: string, x: number, y: number, size: number, ink: string) {
  if (kind !== 'swim' && kind !== 'bike' && kind !== 'run') return;
  const glyph = sportGlyph(kind);
  ctx.save();
  ctx.translate(x - size / 2, y - size / 2);
  ctx.scale(size / 256, size / 256);
  ctx.translate(glyph.x, glyph.y);
  ctx.scale(glyph.scale, glyph.scale);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.lineWidth = ICON_STROKE / glyph.scale;
  for (const m of glyph.marks) {
    const p = new Path2D(m.d);
    if (m.kind === 'outline') {
      ctx.fill(p);
      continue;
    }
    if (m.kind === 'solid') ctx.fill(p);
    ctx.stroke(p);
  }
  ctx.restore();
}

/** Each leg's tag, with a leader to its stretch of the route. */
function legTags(ctx: Ctx, frame: number) {
  const v = viewFor(frame);
  const fade = 1 - progress(frame, OUTRO - 8, OUTRO + 10);
  if (fade <= 0) return;
  legs.forEach((leg, i) => {
    const enter = easeOut(progress(frame, leg.to - 4, leg.to + 14));
    if (enter <= 0) return;
    const { slot, at } = tags[i];
    const anchor = screen(v, model.pts[at]!);
    const small = leg.kind === 'transition';
    const { x, w, h } = slot;
    const y = slot.y + (1 - enter) * 26;
    // The leader leaves the tag from the edge that faces its point.
    const end: [number, number] = [clamp(anchor[0], x + h / 2, x + w - h / 2), anchor[1] < y ? y : y + h];
    ctx.save();
    ctx.globalAlpha = fade * clamp(enter * 1.6);
    const along = easeOut(progress(frame, leg.to - 4, leg.to + 10));
    shadowed(ctx, () => {
      ctx.strokeStyle = leg.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(anchor[0], anchor[1]);
      ctx.lineTo(anchor[0] + (end[0] - anchor[0]) * along, anchor[1] + (end[1] - anchor[1]) * along);
      ctx.stroke();
    }, 8, 0.8);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(anchor[0], anchor[1], 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = leg.color;
    ctx.lineWidth = 3;
    ctx.stroke();

    shadowed(ctx, () => {
      ctx.fillStyle = 'rgba(7,16,30,0.82)';
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, h / 2);
      ctx.fill();
    }, 22, 0.5);
    ctx.strokeStyle = `${leg.color}99`;
    ctx.lineWidth = 2;
    ctx.stroke();
    const cx = x + h / 2;
    const cy = y + h / 2;
    ctx.fillStyle = leg.color;
    ctx.beginPath();
    ctx.arc(cx, cy, h / 2 - 5, 0, Math.PI * 2);
    ctx.fill();
    if (small) {
      text(ctx, leg.label, cx, cy + 8, `700 23px ${DISPLAY}`, '#0a1422', 'center');
      text(ctx, leg.time, x + h + 10, cy + 11, `600 32px ${DISPLAY}`, '#fff');
    } else {
      sportIcon(ctx, leg.kind, cx, cy, h * 0.66, '#0a1422');
      const tx = x + h + 10;
      const dw = text(ctx, leg.distance, tx, y + 43, `700 40px ${DISPLAY}`, '#fff');
      text(ctx, leg.label, tx + dw + 10, y + 43, `600 22px ${DISPLAY}`, leg.color, 'left', 1.5);
      text(ctx, `${leg.time}  ·  ${leg.pace}`, tx, y + 74, `500 20px ${BODY}`, 'rgba(255,255,255,0.88)');
    }
    ctx.restore();
  });
}

function placeNames(ctx: Ctx, frame: number) {
  const v = viewFor(frame);
  const a = easeOut(progress(frame, 14, 44)) * (1 - 0.6 * progress(frame, OUTRO, OUTRO + 30));
  for (const l of labels) {
    const [x, y] = project(v, l.at[0], l.at[1], 0);
    const half = l.text.length * 9;
    ctx.save();
    ctx.globalAlpha = a * (l.ring === 'near' ? 0.92 : 0.72);
    shadowed(ctx, () => text(ctx, nameCaps(l.text), clamp(x, half + 30, W - half - 30), y, `600 20px ${BODY}`, l.kind === 'water' ? '#a8e6ff' : '#e3edf5', 'center', 3.5), 6, 0.9);
    ctx.restore();
  }
}

function header(ctx: Ctx, frame: number, c: Conditions) {
  const enter = easeOut(progress(frame, 0, 20));
  // A soft dark veil keeps the type legible over a bright sky.
  ctx.save();
  ctx.translate(200, 270);
  ctx.scale(1.5, 1);
  const g = ctx.createRadialGradient(0, 0, 60, 0, 0, 380);
  g.addColorStop(0, 'rgba(4,12,24,0.46)');
  g.addColorStop(1, 'rgba(4,12,24,0)');
  ctx.fillStyle = g;
  ctx.fillRect(-400, -400, 800, 800);
  ctx.restore();

  ctx.save();
  ctx.globalAlpha = enter;
  ctx.translate(0, (1 - enter) * 18);
  const date = new Date(activity.startTime).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).toUpperCase();
  shadowed(ctx, () => {
    text(ctx, `${areaName.toUpperCase()}  ·  ${date}`, 72, 128, `600 25px ${BODY}`, 'rgba(255,255,255,0.9)', 'left', 5);
    text(ctx, 'TRIATHLON', 68, 238, `700 128px ${DISPLAY}`, '#fff', 'left', 1);
  });
  ctx.restore();
  // Garmin's credit: on every frame, never animated.
  shadowed(ctx, () => text(ctx, (garminCredit(activity.source) ?? '').toUpperCase(), 72, 283, `600 24px ${BODY}`, 'rgba(255,255,255,0.88)', 'left', 2.9), 10, 0.8);

  // Weather, with an arrow that points where the wind is going on the map as it stands on screen.
  ctx.save();
  ctx.globalAlpha = easeOut(progress(frame, 8, 28));
  const t = weatherText({ sky: c.sky, night: c.night, temp: c.temp, wind: c.wind, windFrom: c.windFrom, credit: null });
  const y = 352;
  shadowed(ctx, () => {
    ctx.save();
    ctx.translate(70, y - 38);
    ctx.scale(52 / 256, 52 / 256);
    ctx.fillStyle = '#fff';
    ctx.fill(new Path2D(WEATHER_ICONS[weatherIcon(c)]));
    ctx.restore();
    const w = text(ctx, t.temp, 136, y + 3, `700 52px ${DISPLAY}`, '#fff');
    text(ctx, SKY_LABEL[c.sky].toUpperCase() + (c.night ? ' · NIGHT' : ''), 136 + w + 18, y - 3, `600 24px ${BODY}`, 'rgba(255,255,255,0.88)', 'left', 3);
  });
  const v = viewFor(frame);
  const dir = windVector(c.windFrom);
  const o = project(v, 0, 0, 0);
  const d = project(v, dir[0] * 200, dir[1] * 200, 0);
  const n = project(v, 0, 200, 0);
  const cx = 116;
  const cy = 425;
  ctx.fillStyle = 'rgba(7,16,30,0.6)';
  ctx.beginPath();
  ctx.arc(cx, cy, 42, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();
  // North on the map.
  const na = Math.atan2(n[1] - o[1], n[0] - o[0]);
  text(ctx, 'N', cx + Math.cos(na) * 29, cy + Math.sin(na) * 29 + 6, `700 17px ${BODY}`, '#ffb938', 'center');
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(Math.atan2(d[1] - o[1], d[0] - o[0]));
  ctx.strokeStyle = '#fff';
  ctx.fillStyle = '#fff';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-19, 0);
  ctx.lineTo(10, 0);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(22, 0);
  ctx.lineTo(4, -10);
  ctx.lineTo(4, 10);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  shadowed(ctx, () => {
    const kmh = Math.round(c.wind);
    text(ctx, kmh < 2 ? 'CALM' : `${kmh} KM/H`, 178, cy - 1, `700 34px ${DISPLAY}`, '#fff');
    if (kmh >= 2) text(ctx, `WIND FROM ${compassPoint(c.windFrom)}`, 178, cy + 29, `600 20px ${BODY}`, 'rgba(255,255,255,0.82)', 'left', 2.5);
  });
  ctx.restore();
}

/** The race as one bar of its legs, filling as the route draws. */
function raceBar(ctx: Ctx, frame: number) {
  const a = easeOut(progress(frame, 10, 30)) * (1 - progress(frame, OUTRO - 6, OUTRO + 12));
  if (a <= 0) return;
  const x = 72;
  const w = W - 144;
  const y = 1700;
  ctx.save();
  ctx.globalAlpha = a;
  const total = activity.legs.reduce((m, l) => m + (l.end - l.start), 0);
  // Transitions get a little more than their share, so they can be seen and named.
  const shares = activity.legs.map((l) => Math.max((l.end - l.start) / total, 0.055));
  const sum = shares.reduce((m, s) => m + s, 0);
  let at = x;
  let clock = 0;
  legs.forEach((leg, i) => {
    const sw = (shares[i] / sum) * w;
    const u = progress(frame, leg.from, leg.to);
    const real = activity.legs[i].end - activity.legs[i].start;
    clock += real * u;
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath();
    ctx.roundRect(at + 3, y, sw - 6, 12, 6);
    ctx.fill();
    if (u > 0) {
      ctx.fillStyle = leg.color;
      ctx.beginPath();
      ctx.roundRect(at + 3, y, Math.max(12, (sw - 6) * u), 12, 6);
      ctx.fill();
    }
    shadowed(ctx, () => text(ctx, leg.label, at + sw / 2, y + 46, `600 22px ${BODY}`, u > 0 ? '#fff' : 'rgba(255,255,255,0.5)', 'center', 2), 8, 0.8);
    at += sw;
  });
  shadowed(ctx, () => {
    text(ctx, formatClock((clock * activity.moving) / total, true), x, y - 30, `700 84px ${DISPLAY}`, '#fff');
    text(ctx, 'RACE TIME', W - x, y - 34, `600 22px ${BODY}`, 'rgba(255,255,255,0.75)', 'right', 4);
  });
  ctx.restore();
}

function card(ctx: Ctx, frame: number) {
  const k = progress(frame, OUTRO + 6, OUTRO + 44);
  if (k <= 0) return;
  const enter = easeOut(k);
  ctx.save();
  ctx.globalAlpha = enter;
  const g = ctx.createLinearGradient(0, 900, 0, 1180);
  g.addColorStop(0, 'rgba(5,12,24,0)');
  g.addColorStop(1, 'rgba(5,12,24,0.72)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 900, W, H - 900);
  ctx.translate(0, (1 - enter) * 60);
  const x = 56;
  const w = W - 112;
  const y = 1056;
  shadowed(ctx, () => {
    ctx.fillStyle = 'rgba(8,17,32,0.84)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, 712, 40);
    ctx.fill();
  }, 40, 0.5);
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 2;
  ctx.stroke();
  text(ctx, 'TOTAL TIME', x + 48, y + 62, `600 23px ${BODY}`, 'rgba(255,255,255,0.62)', 'left', 4);
  text(ctx, totals.time, x + 44, y + 188, `700 132px ${DISPLAY}`, '#fff');
  text(ctx, 'DISTANCE', x + w - 48, y + 62, `600 23px ${BODY}`, 'rgba(255,255,255,0.62)', 'right', 4);
  text(ctx, totals.distance, x + w - 48, y + 182, `700 84px ${DISPLAY}`, '#fff', 'right');
  // Split bar.
  const total = activity.legs.reduce((m, l) => m + (l.end - l.start), 0);
  let at = x + 48;
  activity.legs.forEach((l, i) => {
    const sw = ((l.end - l.start) / total) * (w - 96);
    ctx.fillStyle = legs[i].kind === 'transition' ? 'rgba(255,255,255,0.75)' : legs[i].color;
    ctx.fillRect(at, y + 220, Math.max(3, sw - 4), 10);
    at += sw;
  });
  let ry = y + 258;
  legs.forEach((leg: LegInfo, i) => {
    const small = leg.kind === 'transition';
    const h = small ? 58 : 100;
    const a = easeOut(progress(frame, OUTRO + 16 + i * 5, OUTRO + 40 + i * 5));
    ctx.save();
    ctx.globalAlpha = enter * a;
    ctx.translate((1 - a) * 40, 0);
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.fillRect(x + 48, ry, w - 96, 1.5);
    const mid = ry + h / 2;
    if (small) {
      text(ctx, leg.label, x + 132, mid + 9, `600 30px ${DISPLAY}`, 'rgba(255,255,255,0.65)', 'left', 2);
      text(ctx, leg.time, x + w - 48, mid + 11, `600 34px ${DISPLAY}`, 'rgba(255,255,255,0.75)', 'right');
    } else {
      ctx.fillStyle = leg.color;
      ctx.beginPath();
      ctx.arc(x + 82, mid, 34, 0, Math.PI * 2);
      ctx.fill();
      sportIcon(ctx, leg.kind, x + 82, mid, 50, '#0a1422');
      text(ctx, leg.label, x + 132, mid - 6, `600 26px ${DISPLAY}`, leg.color, 'left', 2);
      text(ctx, leg.distance, x + 132, mid + 34, `700 40px ${DISPLAY}`, '#fff');
      text(ctx, leg.pace, x + 600, mid + 13, `500 30px ${BODY}`, 'rgba(255,255,255,0.75)', 'right');
      text(ctx, leg.time, x + w - 48, mid + 19, `700 54px ${DISPLAY}`, '#fff', 'right');
    }
    ctx.restore();
    ry += h;
  });
  ctx.restore();
}

export function drawOverlay(ctx: Ctx, frame: number, c: Conditions) {
  placeNames(ctx, frame);
  legTags(ctx, frame);
  header(ctx, frame, c);
  raceBar(ctx, frame);
  card(ctx, frame);
  // Static credits.
  if (frame >= OUTRO + 6) {
    shadowed(ctx, () => text(ctx, `Made with endou · Powered by Strava · ${OPEN_METEO_CREDIT}`, W / 2, 1810, `500 24px ${BODY}`, 'rgba(255,255,255,0.86)', 'center'), 8, 0.9);
  }
  shadowed(ctx, () => text(ctx, '© OpenStreetMap', W - 40, H - 36, `500 22px ${BODY}`, 'rgba(255,255,255,0.8)', 'right'), 6, 0.95);
}
