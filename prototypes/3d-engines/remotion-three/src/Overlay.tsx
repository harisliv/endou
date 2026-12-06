// The text over the scene, as plain DOM and SVG: the web renderer draws it natively, so it stays crisp.
// Anything pinned to the world is placed with the same projection the three.js camera uses.
import { WIRE_LABEL_SIZE } from '../../../../packages/core/src/story/wire';
import { formatClock, formatDistance } from '../../../../packages/core/src/story/format';
import { compassPoint, OPEN_METEO_CREDIT } from '../../../../packages/core/src/weather';
import { WEATHER_ICONS, weatherIcon } from '../../../../packages/core/src/weatherIcons';
import type { CSSProperties } from 'react';
import { CARD_FROM, clamp01, DURATION, HEIGHT, LEG_FRAMES, project, ramp, WIDTH, type Conditions, type Model, type Vec3 } from './data';
import { BODY, DISPLAY } from './fonts';

const shadow = '0 2px 14px rgba(0,8,20,0.55), 0 1px 3px rgba(0,8,20,0.6)';

const at = (x: number, y: number, extra: CSSProperties = {}): CSSProperties => ({ position: 'absolute', left: x, top: y, whiteSpace: 'nowrap', ...extra });

/** Where each leg's tag sits on screen (fixed, so tags never collide), with a leader to its place on the route. */
const SLOTS: { x: number; y: number; w: number }[] = [
  { x: 608, y: 1424, w: 412 }, // swim
  { x: 812, y: 730, w: 208 }, // T1
  { x: 60, y: 1424, w: 412 }, // bike
  { x: 812, y: 826, w: 208 }, // T2
  { x: 334, y: 1590, w: 412 }, // run
];

const tagHeight = (kind: string) => (kind === 'transition' ? 74 : 132);

export function Overlay({ model, cond, frame }: { model: Model; cond: Conditions; frame: number }) {
  const view = model.viewAt(frame);
  const screen = (p: Vec3, z = p[2]) => project(view, p[0], p[1], z);
  // The turntable turns the world; core's projection turns it the same way.
  const card = ramp(frame, CARD_FROM, CARD_FROM + 30);
  const intro = ramp(frame, 0, 24);
  const { activity } = model.race;
  const date = new Date(activity.startTime).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const total = formatDistance(activity.distance);
  const device = activity.source.devices[0];

  return (
    <div style={{ position: 'absolute', inset: 0, fontFamily: BODY, color: '#fff' }}>
      {/* Darkens the top and bottom just enough for the text to read on any sky. */}
      <div style={{ position: 'absolute', left: 0, top: 0, width: WIDTH, height: 560, background: 'linear-gradient(180deg, rgba(2,10,24,0.55) 0%, rgba(2,10,24,0.22) 60%, rgba(2,10,24,0) 100%)' }} />
      <div style={{ position: 'absolute', left: 0, top: HEIGHT - 460, width: WIDTH, height: 460, background: 'linear-gradient(0deg, rgba(2,8,18,0.72) 0%, rgba(2,8,18,0) 100%)' }} />

      {/* Names pinned to the ground. */}
      {model.names.map((n) => {
        const [x, y] = project(view, n.at[0], n.at[1], 0);
        const o = ramp(frame, 30, 60) * (1 - ramp(frame, CARD_FROM, CARD_FROM + 20)) * (n.ring === 'near' ? 0.88 : 0.66);
        // A name gives way to a tag that lands on it.
        const half = n.text.length * 10;
        const covered = model.legs.reduce((most, leg, i) => {
          const s = SLOTS[i];
          const hit = x + half > s.x && x - half < s.x + s.w && y + 18 > s.y && y - 18 < s.y + tagHeight(leg.kind);
          return hit ? Math.max(most, ramp(frame, LEG_FRAMES[i][1] - 18, LEG_FRAMES[i][1] - 6)) : most;
        }, 0);
        if (o * (1 - covered) <= 0) return null;
        return (
          <div key={n.text} style={{ position: 'absolute', left: x - 300, top: y - 16, width: 600, textAlign: 'center', fontSize: WIRE_LABEL_SIZE - 3, fontWeight: 600, letterSpacing: 4, textTransform: 'uppercase', textShadow: shadow, opacity: o * (1 - covered) }}>
            {n.text}
          </div>
        );
      })}

      <Header frame={frame} title="TRIATHLON" subtitle={`${model.race.map.areaName} · ${date}`} device={device} />
      <WeatherBlock cond={cond} yaw={view.yaw} pitch={view.pitch} opacity={intro} />

      <Tags model={model} frame={frame} screen={screen} />

      {/* Live distance and time while the race draws. */}
      <Totals model={model} frame={frame} />

      {card > 0 && (
        <div style={{ position: 'absolute', left: 48, top: 1168 + (1 - card) * 70, width: 984, height: 628, opacity: card, borderRadius: 44, background: 'rgba(6,16,32,0.86)', border: '2px solid rgba(255,255,255,0.14)' }}>
          {[
            ['TIME', formatClock(activity.duration)],
            ['DISTANCE', `${total.value} ${total.unit}`],
            ['AVG HEART', `${activity.avgHr} bpm`],
          ].map(([label, value], i) => (
            <div key={label} style={at([48, 390, 700][i], 34)}>
              <div style={{ fontSize: 24, fontWeight: 700, letterSpacing: 5, opacity: 0.62 }}>{label}</div>
              <div style={{ fontFamily: DISPLAY, fontSize: 78, fontWeight: 800, lineHeight: 1.08 }}>{value}</div>
            </div>
          ))}
          <div style={{ position: 'absolute', left: 48, top: 174, width: 888, height: 2, background: 'rgba(255,255,255,0.16)' }} />
          {model.legs.map((leg, i) => {
            const o = ramp(frame, CARD_FROM + 8 + i * 4, CARD_FROM + 24 + i * 4);
            const small = leg.kind === 'transition';
            return (
              <div key={i} style={{ position: 'absolute', left: 48 + (1 - o) * 40, top: 196 + i * 74, width: 888, height: 66, opacity: o }}>
                <div style={{ position: 'absolute', left: 0, top: 13, width: 10, height: 40, borderRadius: 5, background: leg.color }} />
                <div style={at(30, 6, { fontFamily: DISPLAY, fontSize: 44, fontWeight: 700, opacity: small ? 0.6 : 1 })}>{leg.label}</div>
                <div style={at(180, 13, { fontSize: 32, fontWeight: 600, opacity: 0.85 })}>{leg.distance}</div>
                <div style={at(406, 5, { fontFamily: DISPLAY, fontSize: 46, fontWeight: 700, opacity: small ? 0.6 : 1 })}>{leg.time}</div>
                <div style={{ position: 'absolute', right: 0, top: 13, fontSize: 32, fontWeight: 600, whiteSpace: 'nowrap', color: leg.color }}>{leg.pace}</div>
              </div>
            );
          })}
          <div style={{ position: 'absolute', left: 48, top: 576, width: 888, height: 30, fontSize: 25, fontWeight: 600 }}>
            <div style={at(0, 0)}>Made with endou · Powered by Strava</div>
            <div style={{ position: 'absolute', right: 0, top: 0, whiteSpace: 'nowrap', opacity: 0.8 }}>{OPEN_METEO_CREDIT}</div>
          </div>
        </div>
      )}

      <div style={{ position: 'absolute', right: 40, top: HEIGHT - 58, fontSize: 24, fontWeight: 600, textShadow: shadow, opacity: 0.85 }}>© OpenStreetMap</div>
    </div>
  );
}

function Header({ frame, title, subtitle, device }: { frame: number; title: string; subtitle: string; device: string | undefined }) {
  const u = ramp(frame, 0, 20);
  return (
    <>
      <div style={at(64, 96, { fontFamily: DISPLAY, fontSize: 150, fontWeight: 800, lineHeight: 1, letterSpacing: 1, textShadow: shadow })}>{title}</div>
      {/* Static and on every frame, as Garmin's brand guidelines ask. */}
      {device && <div style={at(70, 254, { fontSize: 34, fontWeight: 700, textShadow: shadow })}>{device}</div>}
      <div style={at(70, 304, { fontSize: 30, fontWeight: 500, textShadow: shadow, opacity: u * 0.88 })}>{subtitle}</div>
    </>
  );
}

/** Temperature, wind and sky, with a compass lying in the same perspective as the map. */
function WeatherBlock({ cond, yaw, pitch, opacity }: { cond: Conditions; yaw: number; pitch: number; opacity: number }) {
  const R = 58;
  const flat = Math.sin(pitch) + 0.14;
  // A world direction (x east, y north) on the compass disc, turned with the map.
  const dir = (x: number, y: number, r: number): [number, number] => [(x * Math.cos(yaw) - y * Math.sin(yaw)) * r, -(x * Math.sin(yaw) + y * Math.cos(yaw)) * r * flat];
  const line = (p: [number, number]) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
  let arrow = '';
  if (cond.windTo) {
    const [wx, wy] = cond.windTo;
    const pts = [dir(wx, wy, R * 0.95), dir(-wy * 0.42 + wx * 0.25, wx * 0.42 + wy * 0.25, R), dir(wx * 0.4, wy * 0.4, R), dir(-wx * 0.95, -wy * 0.95, R), dir(wx * 0.4, wy * 0.4, R), dir(wy * 0.42 + wx * 0.25, -wx * 0.42 + wy * 0.25, R)];
    arrow = `M${pts.map(line).join('L')}Z`;
  }
  const [nx, ny] = dir(0, 1, R + 26);
  return (
    <div style={{ position: 'absolute', left: 64, top: 368, width: 952, height: 130, opacity }}>
      <svg width={78} height={78} viewBox="0 0 256 256" style={{ position: 'absolute', left: 0, top: 8 }}>
        <path d={WEATHER_ICONS[weatherIcon(cond)]} fill="#fff" />
      </svg>
      <div style={at(98, -8, { fontFamily: DISPLAY, fontSize: 96, fontWeight: 800, textShadow: shadow, lineHeight: 1.1 })}>{cond.temp}</div>
      <div style={at(310, 12, { fontSize: 31, fontWeight: 700, letterSpacing: 2, textShadow: shadow })}>{cond.wind}</div>
      <div style={at(310, 56, { fontSize: 28, fontWeight: 500, textShadow: shadow, opacity: 0.85 })}>
        {cond.label}
        {cond.night ? ' night' : ''}
        {cond.windFrom === null ? '' : ` · blowing from the ${compassPoint(cond.windFrom)}`}
      </div>
      {cond.windTo && (
        <svg width={200} height={170} viewBox="-100 -85 200 170" style={{ position: 'absolute', left: 778, top: -22 }}>
          <ellipse cx={0} cy={0} rx={R} ry={R * flat} fill="rgba(3,14,30,0.4)" stroke="rgba(255,255,255,0.55)" strokeWidth={2} />
          <path d={arrow} fill="#e9fbff" />
          <text x={nx} y={ny + 9} textAnchor="middle" fontFamily={BODY} fontSize={26} fontWeight={800} fill="#fff">N</text>
        </svg>
      )}
    </div>
  );
}

function Tags({ model, frame, screen }: { model: Model; frame: number; screen: (p: Vec3) => [number, number] }) {
  const out = ramp(frame, CARD_FROM - 6, CARD_FROM + 10);
  const shown = model.legs.map((leg, i) => {
    const start = LEG_FRAMES[i][1] - 6;
    const u = clamp01((frame - start) / 14) * (1 - out);
    if (u <= 0) return null;
    const slot = SLOTS[i];
    const h = tagHeight(leg.kind);
    const [ax, ay] = screen(leg.mid);
    // The leader leaves the tag from the edge nearest its spot.
    const tx = Math.max(slot.x + 24, Math.min(slot.x + slot.w - 24, ax));
    const ty = ay < slot.y ? slot.y : ay > slot.y + h ? slot.y + h : slot.y + h / 2;
    const grow = 1 - (1 - u) ** 3;
    return { leg, slot, h, ax, ay, tx, ty, u, grow, i };
  });
  const list = shown.filter((s) => s !== null);
  return (
    <>
      <svg width={WIDTH} height={HEIGHT} style={{ position: 'absolute', left: 0, top: 0 }}>
        {list.map((s) => (
          <g key={s.i} opacity={s.u}>
            <line x1={s.ax} y1={s.ay} x2={s.ax + (s.tx - s.ax) * s.grow} y2={s.ay + (s.ty - s.ay) * s.grow} stroke={s.leg.color} strokeWidth={3} />
            <circle cx={s.ax} cy={s.ay} r={9} fill={s.leg.color} stroke="#04101c" strokeWidth={3} />
          </g>
        ))}
      </svg>
      {list.map((s) => (
        <div key={s.i} style={{ position: 'absolute', left: s.slot.x, top: s.slot.y + (1 - s.grow) * 24, width: s.slot.w, height: s.h, opacity: s.u, borderRadius: 22, background: 'rgba(5,15,30,0.82)', border: `3px solid ${s.leg.color}` }}>
          {s.leg.kind === 'transition' ? (
            <>
              <div style={at(22, 10, { fontFamily: DISPLAY, fontSize: 40, fontWeight: 800 })}>{s.leg.label}</div>
              <div style={at(92, 10, { fontFamily: DISPLAY, fontSize: 40, fontWeight: 600 })}>{s.leg.time}</div>
            </>
          ) : (
            <>
              <div style={at(22, 8, { fontFamily: DISPLAY, fontSize: 46, fontWeight: 800, color: s.leg.color })}>{s.leg.label}</div>
              <div style={{ position: 'absolute', right: 20, top: 17, fontSize: 30, fontWeight: 700, whiteSpace: 'nowrap' }}>{s.leg.distance}</div>
              <div style={at(22, 66, { fontFamily: DISPLAY, fontSize: 46, fontWeight: 700 })}>{s.leg.time}</div>
              <div style={{ position: 'absolute', right: 20, top: 78, fontSize: 28, fontWeight: 600, whiteSpace: 'nowrap', opacity: 0.9 }}>{s.leg.pace}</div>
            </>
          )}
        </div>
      ))}
    </>
  );
}

/** The race clock, counting up as the legs draw; it hands over to the closing card. */
function Totals({ model, frame }: { model: Model; frame: number }) {
  const o = ramp(frame, 20, 36) * (1 - ramp(frame, CARD_FROM - 10, CARD_FROM + 6));
  if (o <= 0 || frame >= DURATION) return null;
  const { legs, duration, distance } = model.race.activity;
  let seconds = 0;
  let metres = 0;
  LEG_FRAMES.forEach(([a, b], i) => {
    const u = clamp01((frame - a) / (b - a));
    seconds += (legs[i].end - legs[i].start) * u;
    metres += legs[i].distance * u;
  });
  const done = frame >= LEG_FRAMES[4][1];
  return (
    <div style={{ position: 'absolute', left: 64, top: 1752, width: 952, height: 80, opacity: o, textShadow: shadow }}>
      <div style={at(0, 0, { fontFamily: DISPLAY, fontSize: 70, fontWeight: 800 })}>{formatClock(done ? duration : seconds, true)}</div>
      <div style={{ position: 'absolute', right: 0, top: 0, fontFamily: DISPLAY, fontSize: 70, fontWeight: 800, whiteSpace: 'nowrap' }}>{((done ? distance : metres) / 1000).toFixed(1)} km</div>
    </div>
  );
}
