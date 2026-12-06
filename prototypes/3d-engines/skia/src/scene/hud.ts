// Everything flat on top of the scene: header, Garmin credit, weather, wind compass, leg tags,
// the running clock, the closing totals card and the other credits.
import { formatClock, formatDistance } from '../../../../../packages/core/src/story/format';
import { garminCredit, movingAt } from '../../../../../packages/core/src/model';
import { project, type View } from '../../../../../packages/core/src/story/scenes/perspective';
import { sportGlyph, ICON_STROKE, type SportIconName } from '../../../../../packages/core/src/sportIcons';
import { OPEN_METEO_CREDIT, SKY_LABEL, compassPoint, weatherText, type Weather } from '../../../../../packages/core/src/weather';
import { WEATHER_ICONS, weatherIcon } from '../../../../../packages/core/src/weatherIcons';
import type { WireModel } from '../../../../../packages/core/src/story/wire';
import type { Wind } from './air';
import { H, W, clamp, col, easeInOut, easeOut, lerp, ramp, type Kit } from './kit';
import type { Palette } from './palette';
import { PaintStyle, TileMode, type SkCanvas, type SkPath } from './sk';
import { CARD, tagRect, type World } from './world';

const ICON: Record<string, SportIconName> = { swim: 'swim', bike: 'bike', run: 'run', other: 'other' };

export function createHud(kit: Kit, world: World, weather: Weather, wind: Wind, pal: Palette) {
  const { Skia, text, rrect } = kit;
  const { activity, map } = world.race;
  const date = new Date(activity.startTime)
    .toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
    .toUpperCase();
  const garmin = garminCredit(activity.source);
  const words = weatherText(weather);

  const fill = kit.paint('#ffffff');
  const line = kit.stroke('#ffffff', 2);
  const svg = new Map<string, SkPath>();
  const pathOf = (d: string) => {
    let p = svg.get(d);
    if (!p) svg.set(d, (p = Skia.Path.MakeFromSVGString(d)!));
    return p;
  };

  function sportIcon(canvas: SkCanvas, name: SportIconName, x: number, y: number, size: number, color: string, alpha = 1) {
    const g = sportGlyph(name);
    canvas.save();
    canvas.translate(x, y);
    canvas.scale(size / 256, size / 256);
    canvas.translate(g.x, g.y);
    canvas.scale(g.scale, g.scale);
    for (const mark of g.marks) {
      const p = pathOf(mark.d);
      const paint = mark.kind === 'line' ? line : fill;
      paint.setColor(col(color, alpha));
      if (mark.kind === 'line') line.setStrokeWidth(ICON_STROKE / g.scale);
      canvas.drawPath(p, paint);
    }
    canvas.restore();
    line.setStrokeWidth(2);
  }

  function weatherGlyph(canvas: SkCanvas, x: number, y: number, size: number, alpha: number) {
    canvas.save();
    canvas.translate(x, y);
    canvas.scale(size / 256, size / 256);
    fill.setColor(col(weather.sky === 'clear' && !weather.night ? '#ffd45a' : '#ffffff', alpha));
    canvas.drawPath(pathOf(WEATHER_ICONS[weatherIcon(weather)]), fill);
    canvas.restore();
  }

  // Darkening behind the header and footer so type stays legible over any sky.
  const scrim = (y0: number, y1: number, a: number) => {
    const p = Skia.Paint();
    p.setShader(
      Skia.Shader.MakeLinearGradient(
        { x: 0, y: y0 }, { x: 0, y: y1 }, [col('#02060f', a), col('#02060f', 0)], null, TileMode.Clamp,
      ),
    );
    return p;
  };
  const topScrim = Skia.Paint();
  topScrim.setShader(
    Skia.Shader.MakeRadialGradient(
      { x: 260, y: 220 }, 640, [col('#02060f', pal.night ? 0.3 : 0.42), col('#02060f', 0)], null, TileMode.Clamp,
    ),
  );
  const bottomScrim = scrim(H, H - 420, 0.72);

  function header(canvas: SkCanvas, f: number) {
    canvas.drawRect(Skia.XYWHRect(0, 0, W, 900), topScrim);
    const a = easeOut(ramp(f, 0, 18));
    const rise = (1 - a) * 24;
    // The Garmin credit stands on every frame, never animated.
    const halo = '#04101f';
    text(canvas, 'TRIATHLON', 64, 214 - rise, { size: 168, weight: 'heavy', alpha: 0.35 + 0.65 * a, track: 0.005 });
    if (garmin) text(canvas, garmin, 68, 268, { size: 38, weight: 'semi', alpha: 0.96, halo, track: 0.02 });
    text(canvas, `${(map.areaName ?? '').toUpperCase()}  ·  ${date}`, 68, 320, { size: 32, weight: 'semi', alpha: 0.78 * a, track: 0.14, halo });

    const y = 352;
    fill.setColor(col('#04101f', 0.42 * a));
    const label = SKY_LABEL[weather.sky].toUpperCase() + (weather.night ? ' NIGHT' : '');
    const tw = kit.measure(words.temp, { size: 72, weight: 'bold' });
    const ww = Math.max(
      kit.measure(words.wind, { size: 30, weight: 'semi', track: 0.08 }),
      kit.measure(label, { size: 30, weight: 'semi', track: 0.16 }),
    );
    const width = 26 + 66 + 18 + tw + 30 + ww + 30;
    rrect(canvas, 64, y, width, 104, 26, fill);
    line.setColor(col('#ffffff', 0.16 * a));
    rrect(canvas, 64, y, width, 104, 26, line);
    weatherGlyph(canvas, 90, y + 19, 66, a);
    text(canvas, words.temp, 174, y + 77, { size: 72, weight: 'bold', alpha: a });
    const x = 174 + tw + 30;
    fill.setColor(col('#ffffff', 0.22 * a));
    canvas.drawRect(Skia.XYWHRect(x - 16, y + 22, 2, 60), fill);
    text(canvas, label, x, y + 46, { size: 30, weight: 'semi', alpha: a, track: 0.16 });
    text(canvas, words.wind, x, y + 84, { size: 30, weight: 'semi', alpha: 0.75 * a, track: 0.08 });
  }

  /** A compass lying on the ground's plane: N turns with the map, the arrow points where the wind goes. */
  function compass(canvas: SkCanvas, v: View, f: number) {
    const a = easeOut(ramp(f, 8, 28)) * (1 - ramp(f, CARD.from - 6, CARD.from + 12));
    if (a <= 0) return;
    const x = 952;
    const y = 404;
    const R = 62;
    const c = Math.cos(v.yaw);
    const s = Math.sin(v.yaw);
    const sp = Math.sin(v.pitch);
    const at = (east: number, north: number, r: number) => ({
      x: x + (east * c - north * s) * r * R,
      y: y - (east * s + north * c) * r * R * sp,
    });
    fill.setColor(col('#04101f', 0.45 * a));
    canvas.drawOval(Skia.XYWHRect(x - R, y - R * sp, R * 2, R * 2 * sp), fill);
    line.setColor(col('#ffffff', 0.45 * a));
    canvas.drawOval(Skia.XYWHRect(x - R, y - R * sp, R * 2, R * 2 * sp), line);
    for (let k = 0; k < 16; k++) {
      const t = (k * Math.PI) / 8;
      const p = at(Math.sin(t), Math.cos(t), k % 4 ? 0.88 : 0.78);
      const q = at(Math.sin(t), Math.cos(t), 1);
      canvas.drawLine(p.x, p.y, q.x, q.y, line);
    }
    const n = at(0, 1, 1.42);
    text(canvas, 'N', n.x, n.y + 9, { size: 26, weight: 'bold', align: 'center', alpha: a, halo: '#04101f' });
    if (weather.windFrom === null) return;
    const tip = at(wind.x, wind.y, 0.78);
    const tail = at(-wind.x, -wind.y, 0.78);
    const left = at(wind.x * 0.26 - wind.y * 0.25, wind.y * 0.26 + wind.x * 0.25, 1);
    const right = at(wind.x * 0.26 + wind.y * 0.25, wind.y * 0.26 - wind.x * 0.25, 1);
    const shaft = kit.stroke('#8fe6ff', 6, a);
    canvas.drawLine(tail.x, tail.y, at(wind.x * 0.3, wind.y * 0.3, 1).x, at(wind.x * 0.3, wind.y * 0.3, 1).y, shaft);
    shaft.dispose?.();
    const b = Skia.PathBuilder.Make();
    b.moveTo(tip.x, tip.y).lineTo(left.x, left.y).lineTo(right.x, right.y).close();
    const head = b.detach();
    fill.setColor(col('#8fe6ff', a));
    canvas.drawPath(head, fill);
    head.dispose?.();
    text(canvas, `FROM ${compassPoint(weather.windFrom)}`, x, y + R * sp + 38, {
      size: 24, weight: 'semi', align: 'center', alpha: 0.9 * a, track: 0.12, halo: '#04101f',
    });
  }

  function tags(canvas: SkCanvas, v: View, m: WireModel, f: number) {
    const gone = 1 - ramp(f, CARD.from - 4, CARD.from + 12);
    if (gone <= 0) return;
    for (const tag of world.tags) {
      const leg = tag.legs[0];
      const t = ramp(f, leg.to - 4, leg.to + 14);
      const p = m.pts[tag.at];
      if (t <= 0 || !p) continue;
      const a = easeOut(t) * gone;
      const r = tagRect(m, v, tag);
      const [x, y] = project(v, p[0], p[1], p[2]);
      // A leader from the route to the nearest edge of the card.
      const ex = clamp(x, r.x0 + 18, r.x1 - 18);
      const ey = clamp(y, r.y0 + 18, r.y1 - 18);
      const grow = easeOut(clamp(t * 1.8));
      line.setColor(col('#ffffff', 0.8 * gone));
      canvas.drawLine(x, y, lerp(x, ex, grow), lerp(y, ey, grow), line);
      fill.setColor(col('#ffffff', gone));
      canvas.drawCircle(x, y, 7, fill);
      fill.setColor(col(leg.kind === 'transition' ? '#06101c' : leg.color, gone));
      canvas.drawCircle(x, y, 4.5, fill);

      canvas.save();
      canvas.translate(r.x0, r.y0 + (1 - a) * 18);
      // The transitions' pill grows when the second one arrives.
      const second = tag.legs[1];
      const w = leg.kind === 'transition' && second ? lerp(tag.w / 2, tag.w, easeOut(ramp(f, second.to - 4, second.to + 10))) : tag.w;
      const h = tag.h;
      fill.setColor(col('#06101c', 0.86 * a));
      rrect(canvas, 0, 0, w, h, 20, fill);
      line.setColor(col(leg.color, 0.8 * a));
      rrect(canvas, 0, 0, w, h, 20, line);
      if (leg.kind === 'transition') {
        tag.legs.forEach((l, k) => {
          const u = a * ramp(f, l.to - 4, l.to + 10);
          text(canvas, l.label, 22 + k * 162, 42, { size: 34, weight: 'bold', alpha: u });
          text(canvas, l.time, 70 + k * 162, 42, { size: 34, weight: 'semi', alpha: 0.8 * u });
        });
      } else {
        fill.setColor(col(leg.color, a));
        rrect(canvas, 0, 0, 12, h, 6, fill);
        sportIcon(canvas, ICON[leg.kind] ?? 'other', 28, 12, 40, leg.color, a);
        text(canvas, leg.label, 80, 44, { size: 32, weight: 'bold', color: leg.color, alpha: a, track: 0.14 });
        text(canvas, leg.distance, 30, 91, { size: 50, weight: 'heavy', alpha: a });
        text(canvas, leg.time, w - 20, 91, { size: 40, weight: 'bold', alpha: a, align: 'right' });
        text(canvas, leg.pace, 30, 124, { size: 30, weight: 'semi', alpha: 0.82 * a });
      }
      canvas.restore();
    }
  }

  /** The race clock and a bar that fills sport by sport while the line draws. */
  function ticker(canvas: SkCanvas, f: number) {
    const a = easeOut(ramp(f, 10, 28)) * (1 - ramp(f, CARD.from - 8, CARD.from + 8));
    if (a <= 0) return;
    const head = world.head(f);
    const i = Math.min(activity.points.length - 1, Math.floor(head));
    const done = f >= world.legs[world.legs.length - 1].to;
    const p = activity.points[i];
    const clock = done ? activity.moving : movingAt(activity, p.t);
    const dist = formatDistance(done ? activity.distance : p.dist);
    const y = 1716;
    text(canvas, formatClock(clock, true), 64, y + 66, { size: 104, weight: 'heavy', alpha: a });
    text(canvas, `${dist.value} ${dist.unit.toUpperCase()}`, W - 64, y + 66, { size: 72, weight: 'bold', align: 'right', alpha: a });
    const total = W - 128;
    // Each leg's share of the bar is its time, with transitions held wide enough to see.
    const shares = world.legs.map((l) => Math.max(0.035, (activity.legs[l.index].end - activity.legs[l.index].start) / activity.duration));
    const sum = shares.reduce((s, x) => s + x, 0);
    let x = 64;
    world.legs.forEach((l, k) => {
      const w = (shares[k] / sum) * total;
      fill.setColor(col('#ffffff', 0.18 * a));
      rrect(canvas, x + 3, y + 92, w - 6, 12, 6, fill);
      const u = ramp(f, l.from, l.to);
      if (u > 0) {
        fill.setColor(col(l.color, a));
        rrect(canvas, x + 3, y + 92, Math.max(6, (w - 6) * u), 12, 6, fill);
      }
      x += w;
    });
  }

  function card(canvas: SkCanvas, f: number) {
    const t = ramp(f, CARD.from + 6, CARD.to + 6);
    if (t <= 0) return;
    const x = 56;
    const w = W - 112;
    const top = 1046 + (1 - easeOut(t)) * 260;
    const a = easeOut(t);
    fill.setColor(col('#050d1a', 0.88 * a));
    rrect(canvas, x, top, w, 766, 44, fill);
    line.setColor(col('#ffffff', 0.14 * a));
    rrect(canvas, x, top, w, 766, 44, line);
    const step = (k: number) => {
      const u = easeOut(ramp(f, CARD.from + 12 + k * 4, CARD.to + 10 + k * 4));
      return { a: u, dy: (1 - u) * 30 };
    };

    let s = step(0);
    text(canvas, 'TOTAL TIME', x + 44, top + 66 + s.dy, { size: 30, weight: 'semi', alpha: 0.6 * s.a, track: 0.18 });
    text(canvas, formatClock(activity.moving * easeInOut(ramp(f, CARD.from + 10, CARD.to + 16)), true), x + 40, top + 206 + s.dy, {
      size: 156, weight: 'heavy', alpha: s.a,
    });
    const d = formatDistance(activity.distance);
    text(canvas, 'DISTANCE', x + w - 44, top + 66 + s.dy, { size: 30, weight: 'semi', alpha: 0.6 * s.a, track: 0.18, align: 'right' });
    text(canvas, `${d.value} ${d.unit}`, x + w - 44, top + 206 + s.dy, { size: 92, weight: 'bold', alpha: s.a, align: 'right' });

    let row = top + 246;
    let k = 1;
    for (const leg of world.legs) {
      if (leg.kind === 'transition') continue;
      s = step(k++);
      fill.setColor(col('#ffffff', 0.12 * s.a));
      canvas.drawRect(Skia.XYWHRect(x + 44, row + s.dy, w - 88, 2), fill);
      fill.setColor(col(leg.color, 0.18 * s.a));
      canvas.drawCircle(x + 82, row + 58 + s.dy, 40, fill);
      sportIcon(canvas, ICON[leg.kind] ?? 'other', x + 55, row + 31 + s.dy, 54, leg.color, s.a);
      text(canvas, leg.label, x + 146, row + 74 + s.dy, { size: 44, weight: 'bold', color: leg.color, alpha: s.a, track: 0.08 });
      text(canvas, leg.distance, x + 452, row + 74 + s.dy, { size: 42, weight: 'semi', alpha: 0.85 * s.a, align: 'right' });
      text(canvas, leg.time, x + 660, row + 74 + s.dy, { size: 48, weight: 'bold', alpha: s.a, align: 'right' });
      text(canvas, leg.pace, x + w - 44, row + 74 + s.dy, { size: 36, weight: 'semi', alpha: 0.75 * s.a, align: 'right' });
      row += 112;
    }
    s = step(k++);
    fill.setColor(col('#ffffff', 0.12 * s.a));
    canvas.drawRect(Skia.XYWHRect(x + 44, row + s.dy, w - 88, 2), fill);
    const trans = world.legs.filter((l) => l.kind === 'transition').map((l) => `${l.label} ${l.time}`).join('   ·   ');
    text(canvas, trans, x + 44, row + 52 + s.dy, { size: 32, weight: 'semi', alpha: 0.65 * s.a, track: 0.06 });
    text(canvas, `${words.temp}  ·  ${words.wind}`, x + w - 44, row + 52 + s.dy, {
      size: 32, weight: 'semi', alpha: 0.65 * s.a, align: 'right', track: 0.04,
    });

    s = step(k);
    const mid = W / 2;
    text(canvas, 'Made with endou · Powered by Strava', mid, top + 692 + s.dy, { size: 40, weight: 'bold', align: 'center', alpha: s.a });
    text(canvas, OPEN_METEO_CREDIT, mid, top + 738 + s.dy, { size: 30, weight: 'semi', align: 'center', alpha: 0.75 * s.a, track: 0.04 });
  }

  function footer(canvas: SkCanvas) {
    canvas.drawRect(Skia.XYWHRect(0, H - 420, W, 420), bottomScrim);
  }
  /** The map's credit stands on every frame the map shows, which is all of them. */
  function mapCredit(canvas: SkCanvas) {
    text(canvas, '© OpenStreetMap', 64, H - 46, { size: 30, weight: 'semi', alpha: 0.88, halo: '#04101f' });
  }

  line.setStyle(PaintStyle.Stroke);
  return { header, compass, tags, ticker, card, footer, mapCredit };
}
