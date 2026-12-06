// The composition. Order, bottom to top: sky canvas, ground and route SVG, air canvas, type.
// Render-safe only: no z-index, CSS 3D, blend modes, filters or clip-paths in the DOM.

import { loadFont } from '@remotion/google-fonts/SpaceGrotesk';
import { useLayoutEffect, useMemo, useRef } from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { garminCredit } from '../../../../packages/core/src/model';
import { nameCaps } from '../../../../packages/core/src/story/mapNames';
import { formatClock, formatDistance, formatPace } from '../../../../packages/core/src/story/format';
import { project, type View } from '../../../../packages/core/src/story/scenes/perspective';
import { wirePointAt, wireSketchPaths, type Vec3 } from '../../../../packages/core/src/story/wire';
import { SKY_LABEL, weatherText } from '../../../../packages/core/src/weather';
import { WEATHER_ICONS, weatherIcon } from '../../../../packages/core/src/weatherIcons';
import {
  buildScene,
  CARD_START,
  conditions,
  HEIGHT,
  LEG_COLORS,
  LEG_FRAMES,
  placeNames,
  placeTags,
  ramp,
  smooth,
  tagSpecs,
  WIDTH,
  type Conditions,
  type Race,
  type Scene,
  type Tag,
} from './scene';
import { drawAir, drawSky, lookOf } from './weatherCanvas';

const { fontFamily } = loadFont('normal', { weights: ['400', '500', '700'], subsets: ['latin'] });

export type StoryProps = { race: Race; sky: string | null; night: boolean | null };

const f1 = (n: number) => n.toFixed(1);
const line = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

function Layer({
  draw,
  scene,
  c,
}: {
  draw: (ctx: CanvasRenderingContext2D, scene: Scene, c: Conditions, frame: number) => void;
  scene: Scene;
  c: Conditions;
}) {
  const frame = useCurrentFrame();
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (ctx) draw(ctx, scene, c, frame);
  }, [draw, scene, c, frame]);
  return (
    <canvas
      ref={ref}
      width={WIDTH}
      height={HEIGHT}
      style={{ position: 'absolute', left: 0, top: 0, width: WIDTH, height: HEIGHT }}
    />
  );
}

/** The map sketch: thin lines on the ground. */
function Ground({
  scene,
  labels,
  v,
  frame,
  night,
}: {
  scene: Scene;
  labels: ReturnType<typeof placeNames>;
  v: View;
  frame: number;
  night: boolean;
}) {
  const { sketch } = scene;
  const show = smooth(frame / 26);
  const road = night ? '255,208,140' : '255,255,255';
  return (
    <g opacity={show}>
      {(
        [
          ['edge', 0.4],
          ['far', 0.65],
          ['near', 1],
        ] as const
      ).map(([ring, a]) => {
        const m = wireSketchPaths(v, sketch[ring]);
        return (
          <g key={ring}>
            {m.area && <path d={m.area} fill="#58d68d" fillOpacity={0.13 * a} />}
            {m.green && <path d={m.green} {...line} stroke="#7ce0a6" strokeOpacity={0.24 * a} strokeWidth={1} />}
            {m.building && <path d={m.building} {...line} stroke="#ffffff" strokeOpacity={0.24 * a} strokeWidth={1} />}
            {m.water && <path d={m.water} {...line} stroke="#6fd8ff" strokeOpacity={0.85 * a} strokeWidth={2} />}
            {m.street && <path d={m.street} {...line} stroke={`rgb(${road})`} strokeOpacity={0.3 * a} strokeWidth={1.1} />}
            {m.major && <path d={m.major} {...line} stroke={`rgb(${road})`} strokeOpacity={0.55 * a} strokeWidth={1.9} />}
          </g>
        );
      })}
      {labels.map((n) => {
        const [x, y] = project(v, n.at[0], n.at[1], 0);
        // Names fade as they turn toward the header or the panel below.
        const half = n.text.length * 10;
        const a = Math.max(0, Math.min(1, (y - 540) / 60, (1420 - y) / 60, (x - half - 8) / 30, (WIDTH - 8 - x - half) / 30));
        if (a <= 0) return null;
        return (
          <text
            key={n.text}
            x={x}
            y={y + 8}
            textAnchor="middle"
            fontFamily={fontFamily}
            fontWeight={500}
            fontSize={24}
            letterSpacing="0.18em"
            fill={n.kind === 'water' ? '#a8e8ff' : '#ffffff'}
            fillOpacity={0.85 * a}
            stroke="#04101f"
            strokeOpacity={0.6 * a}
            strokeWidth={5}
            paintOrder="stroke"
          >
            {nameCaps(n.text)}
          </text>
        );
      })}
    </g>
  );
}

/** One leg in the air: its wall down to the ground, its shadow, and the line itself with a glow. */
function Leg({ scene, v, k, frame }: { scene: Scene; v: View; k: number; frame: number }) {
  const head = scene.headAt(k, frame);
  if (head === null) return null;
  const { model, legKept, lift, legs } = scene;
  const color = LEG_COLORS[k];
  const transition = legs[k].kind === 'transition';
  const done = frame >= LEG_FRAMES[k][1] + 30;
  const top: [number, number][] = [];
  const foot: [number, number][] = [];
  const add = (p: Vec3, u: number) => {
    top.push(project(v, p[0], p[1], p[2] * u));
    foot.push(project(v, p[0], p[1], 0));
  };
  for (const i of legKept[k]) {
    if (i > head) break;
    add(model.pts[i], done ? 1 : lift(k, i, frame));
  }
  const tip = wirePointAt(model, head);
  if (tip) add(tip, done ? 1 : lift(k, Math.floor(head), frame));
  const path = (l: [number, number][]) => l.map(([x, y], i) => `${i ? 'L' : 'M'}${f1(x)} ${f1(y)}`).join('');
  const d = path(top);
  const wall = `${d}${[...foot]
    .reverse()
    .map(([x, y]) => `L${f1(x)} ${f1(y)}`)
    .join('')}Z`;
  let drops = '';
  for (let i = 0; i < top.length; i += 4)
    if (foot[i][1] - top[i][1] > 4) drops += `M${f1(foot[i][0])} ${f1(foot[i][1])}L${f1(top[i][0])} ${f1(top[i][1])}`;
  const end = top[top.length - 1];
  const drawing = frame < LEG_FRAMES[k][1];
  const swim = legs[k].kind === 'swim';
  return (
    <g>
      {!transition && <path d={path(foot)} {...line} stroke="#000814" strokeOpacity={0.45} strokeWidth={swim ? 5 : 7} />}
      {!transition && <path d={wall} fill={color} fillOpacity={0.13} />}
      {drops && <path d={drops} {...line} stroke={color} strokeOpacity={0.3} strokeWidth={1.2} />}
      {!transition && (
        <>
          <path d={d} {...line} stroke={color} strokeOpacity={0.14} strokeWidth={swim ? 14 : 24} />
          <path d={d} {...line} stroke={color} strokeOpacity={0.3} strokeWidth={swim ? 9 : 13} />
          <path d={d} {...line} stroke="#031020" strokeOpacity={0.55} strokeWidth={swim ? 6 : 9} />
        </>
      )}
      <path
        d={d}
        {...line}
        stroke={color}
        strokeWidth={transition ? 5 : swim ? 3.5 : 5.5}
        strokeDasharray={transition ? '2 10' : undefined}
      />
      {drawing && end && (
        <g>
          <circle cx={end[0]} cy={end[1]} r={26} fill={color} opacity={0.22} />
          <circle cx={end[0]} cy={end[1]} r={13} fill={color} opacity={0.55} />
          <circle cx={end[0]} cy={end[1]} r={7} fill="#fff" />
        </g>
      )}
    </g>
  );
}

/** Rings marking where one sport hands over to the next, and a ripple round the small swim. */
function Marks({ scene, v, frame }: { scene: Scene; v: View; frame: number }) {
  const { model, legs } = scene;
  const swim = legs[0];
  let cx = 0;
  let cy = 0;
  for (let i = swim.first; i <= swim.last; i++) {
    cx += model.pts[i][0];
    cy += model.pts[i][1];
  }
  cx /= swim.last - swim.first + 1;
  cy /= swim.last - swim.first + 1;
  const ringPath = (r: number) => {
    let d = '';
    for (let a = 0; a <= 48; a++) {
      const [x, y] = project(v, cx + Math.cos((a / 48) * Math.PI * 2) * r, cy + Math.sin((a / 48) * Math.PI * 2) * r, 0);
      d += `${a ? 'L' : 'M'}${f1(x)} ${f1(y)}`;
    }
    return d;
  };
  return (
    <g>
      {frame >= LEG_FRAMES[0][0] &&
        [0, 1, 2].map((k) => {
          const u = ((frame - LEG_FRAMES[0][0]) / 54 + k / 3) % 1;
          return (
            <path key={k} d={ringPath(14 + u * 46)} {...line} stroke={LEG_COLORS[0]} strokeOpacity={0.55 * (1 - u)} strokeWidth={2} />
          );
        })}
      {[1, 3].map((k) => {
        if (frame < LEG_FRAMES[k][0]) return null;
        return [legs[k].first, legs[k].last].map((i, j) => {
          const p = model.pts[i];
          const [x, y] = project(v, p[0], p[1], p[2]);
          const u = smooth(ramp(frame, LEG_FRAMES[k][0] + j * 8, LEG_FRAMES[k][0] + 10 + j * 8));
          return (
            <g key={`${k}-${j}`} opacity={u}>
              <circle cx={x} cy={y} r={9} fill="#071427" stroke={LEG_COLORS[j ? k + 1 : k - 1]} strokeWidth={4} />
            </g>
          );
        });
      })}
    </g>
  );
}

const glass = {
  background: 'rgba(5,16,32,0.72)',
  border: '1.5px solid rgba(255,255,255,0.16)',
  borderRadius: 20,
} as const;

function legNumbers(scene: Scene, k: number) {
  const l = scene.legs[k];
  const distance = formatDistance(l.distance);
  const pace = l.kind === 'transition' ? null : formatPace(l.kind, l.distance / l.moving);
  return { distance, time: formatClock(l.moving), pace };
}

/** Each leg's tag, hung on a leader line from its own point of the route. */
function Tags({ scene, v, frame, tags }: { scene: Scene; v: View; frame: number; tags: Tag[] }) {
  const out = 1 - smooth(ramp(frame, CARD_START - 4, CARD_START + 10));
  if (out <= 0) return null;
  const shown = tags.map((tag) => {
    const appear = smooth(ramp(frame, LEG_FRAMES[tag.leg][1], LEG_FRAMES[tag.leg][1] + 14));
    const [ax, ay] = project(v, ...scene.model.pts[tag.anchor]);
    return { tag, appear, ax, ay, x: ax + tag.dx * (0.72 + 0.28 * appear), y: ay + tag.dy * (0.72 + 0.28 * appear) };
  });
  return (
    <AbsoluteFill style={{ opacity: out }}>
      <svg width={WIDTH} height={HEIGHT} style={{ position: 'absolute', left: 0, top: 0 }}>
        {shown.map(({ tag, appear, ax, ay, x, y }) =>
          appear <= 0 ? null : (
            <g key={tag.leg} opacity={appear}>
              <path d={`M${f1(ax)} ${f1(ay)}L${f1(x)} ${f1(y)}`} {...line} stroke="#fff" strokeOpacity={0.6} strokeWidth={2} />
              <circle cx={ax} cy={ay} r={6} fill="#fff" />
            </g>
          ),
        )}
      </svg>
      {shown.map(({ tag, appear, x, y }) => {
        if (appear <= 0) return null;
        const { distance, time, pace } = legNumbers(scene, tag.leg);
        const leg = scene.legs[tag.leg];
        const box = {
          position: 'absolute' as const,
          left: x - tag.w / 2,
          top: y - tag.h / 2,
          width: tag.w,
          height: tag.h,
          opacity: appear,
          boxSizing: 'border-box' as const,
          ...glass,
          background: 'rgba(5,16,32,0.86)',
        };
        if (leg.kind === 'transition')
          return (
            <div key={tag.leg} style={{ ...box, borderRadius: 26, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, fontSize: 26 }}>
              <span style={{ fontWeight: 700 }}>{leg.label}</span>
              <span style={{ opacity: 0.75 }}>{time}</span>
            </div>
          );
        return (
          <div key={tag.leg} style={{ ...box, padding: '12px 20px', borderLeft: `7px solid ${LEG_COLORS[tag.leg]}` }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 22, fontWeight: 700, letterSpacing: '0.12em', color: LEG_COLORS[tag.leg] }}>
              <span>{leg.label}</span>
              <span style={{ color: '#fff', opacity: 0.8, letterSpacing: 0 }}>
                {distance.value} {distance.unit}
              </span>
            </div>
            <div style={{ fontSize: 42, fontWeight: 700, lineHeight: '50px' }}>{time}</div>
            <div style={{ fontSize: 24, opacity: 0.82 }}>
              {pace!.value} {pace!.unit}
            </div>
          </div>
        );
      })}
    </AbsoluteFill>
  );
}

/** A dial turned with the map, so the arrow blows the same way the particles do. */
function Compass({ v, c }: { v: View; c: Conditions }) {
  // The turntable turns the ground anticlockwise by the yaw; screen angles run clockwise from north.
  const north = (-v.yaw * 180) / Math.PI;
  const from = c.windFrom + north;
  const at = (deg: number, r: number) => {
    const a = (deg * Math.PI) / 180;
    return [80 + Math.sin(a) * r, 80 - Math.cos(a) * r] as const;
  };
  const tail = at(from, 50);
  const tip = at(from + 180, 50);
  const head = `M${tip[0]} ${tip[1]}L${at(from + 180 - 26, 26).join(' ')}L${at(from + 180, 32).join(' ')}L${at(from + 180 + 26, 26).join(' ')}Z`;
  const [nx, ny] = at(north, 60);
  const color = `rgb(${lookOf(c).streak})`;
  return (
    <svg width={160} height={160} viewBox="0 0 160 160">
      <circle cx={80} cy={80} r={74} fill="rgba(5,16,32,0.6)" stroke="#fff" strokeOpacity={0.22} strokeWidth={2} />
      {Array.from({ length: 24 }, (_, i) => {
        const [ax, ay] = at(north + i * 15, 74);
        const [bx, by] = at(north + i * 15, i % 6 === 0 ? 66 : 70);
        return <path key={i} d={`M${ax} ${ay}L${bx} ${by}`} stroke="#fff" strokeOpacity={0.4} strokeWidth={2} />;
      })}
      <text x={nx} y={ny + 7} textAnchor="middle" fontFamily={fontFamily} fontWeight={700} fontSize={19} fill="#fff">
        N
      </text>
      <path d={`M${tail[0]} ${tail[1]}L${at(from + 180, 28).join(' ')}`} {...line} stroke={color} strokeWidth={6} />
      <path d={head} fill={color} />
      <circle cx={tail[0]} cy={tail[1]} r={6} fill={color} />
    </svg>
  );
}

function Header({ scene, v, c, frame }: { scene: Scene; v: View; c: Conditions; frame: number }) {
  const { activity, race } = scene;
  const text = weatherText({ sky: c.sky, night: c.night, temp: c.temp, wind: c.windKmh, windFrom: c.windFrom, credit: null });
  const date = new Date(activity.startTime)
    .toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
    .toUpperCase();
  const enter = smooth(ramp(frame, 0, 20));
  return (
    <>
      <div style={{ position: 'absolute', left: 64, top: 92, fontSize: 112, fontWeight: 700, lineHeight: '112px', letterSpacing: '-0.01em' }}>
        TRIATHLON
      </div>
      {/* Garmin's credit: on every frame, never animated. */}
      <div style={{ position: 'absolute', left: 68, top: 216, fontSize: 28, fontWeight: 500, letterSpacing: '0.12em', color: 'rgba(255,255,255,0.88)' }}>
        {(garminCredit(activity.source) ?? '').toUpperCase()}
      </div>
      <div style={{ position: 'absolute', left: 68, top: 258, fontSize: 26, letterSpacing: '0.12em', color: 'rgba(255,255,255,0.62)' }}>
        {`${race.map.areaName?.toUpperCase() ?? ''} · ${date}`}
      </div>
      <div style={{ position: 'absolute', left: 64, top: 322, opacity: enter, display: 'flex', alignItems: 'center', gap: 22 }}>
        <svg width={96} height={96} viewBox="0 0 256 256">
          <path d={WEATHER_ICONS[weatherIcon(c)]} fill={c.sky === 'clear' && !c.night ? '#ffd166' : '#fff'} />
        </svg>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 18 }}>
            <span style={{ fontSize: 80, fontWeight: 700, lineHeight: '84px' }}>{text.temp}</span>
            <span style={{ fontSize: 30, fontWeight: 500, opacity: 0.85 }}>
              {(c.night && c.sky === 'clear' ? 'Clear night' : SKY_LABEL[c.sky]).toUpperCase()}
            </span>
          </div>
          <span style={{ fontSize: 30, fontWeight: 500, letterSpacing: '0.08em', color: 'rgba(255,255,255,0.85)' }}>
            {text.wind}
          </span>
        </div>
      </div>
      <div style={{ position: 'absolute', right: 58, top: 286, opacity: enter }}>
        <Compass v={v} c={c} />
      </div>
    </>
  );
}

/** Under the map while it draws: race clock, distance so far and the five legs filling in turn. */
function Live({ scene, frame }: { scene: Scene; frame: number }) {
  const opacity = smooth(ramp(frame, 10, 26)) * (1 - smooth(ramp(frame, CARD_START - 4, CARD_START + 10)));
  if (opacity <= 0) return null;
  const { legs, points } = scene;
  let k = 0;
  for (let i = 0; i < legs.length; i++) if (frame > LEG_FRAMES[i][0]) k = i;
  const head = scene.headAt(k, frame);
  const at = head === null ? 0 : Math.floor(head);
  const seconds = frame >= LEG_FRAMES[4][1] ? scene.activity.duration : head === null ? 0 : points[at].t;
  const distance = formatDistance(head === null ? 0 : points[at].dist);
  return (
    <div style={{ position: 'absolute', left: 64, right: 64, top: 1530, opacity }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <span style={{ fontSize: 28, fontWeight: 700, letterSpacing: '0.16em', color: LEG_COLORS[k] }}>{legs[k].label}</span>
          <span style={{ fontSize: 104, fontWeight: 700, lineHeight: '108px' }}>{formatClock(seconds, true)}</span>
        </div>
        <span style={{ fontSize: 60, fontWeight: 500, paddingBottom: 12 }}>
          {distance.value}
          <span style={{ fontSize: 32, opacity: 0.7 }}> {distance.unit}</span>
        </span>
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 18 }}>
        {legs.map((l, i) => (
          <div
            key={l.label}
            style={{ flexGrow: Math.max(l.end - l.start, 420), flexBasis: 0, height: 14, borderRadius: 7, background: 'rgba(255,255,255,0.18)', display: 'flex' }}
          >
            <div style={{ width: `${ramp(frame, ...LEG_FRAMES[i]) * 100}%`, height: 14, borderRadius: 7, background: LEG_COLORS[i] }} />
          </div>
        ))}
      </div>
    </div>
  );
}

function Totals({ scene, frame }: { scene: Scene; frame: number }) {
  if (frame < CARD_START) return null;
  const { activity, legs } = scene;
  const enter = (d: number) => {
    const u = smooth(ramp(frame, CARD_START + 6 + d, CARD_START + 24 + d));
    return { opacity: u, transform: `translateY(${(1 - u) * 36}px)` };
  };
  const total = formatDistance(activity.distance);
  return (
    <>
      <div style={{ position: 'absolute', left: 52, right: 52, top: 1112, height: 616, boxSizing: 'border-box', padding: '30px 40px', ...glass, borderRadius: 32, ...enter(0) }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontSize: 24, letterSpacing: '0.16em', opacity: 0.65 }}>TOTAL TIME</span>
            <span style={{ fontSize: 112, fontWeight: 700, lineHeight: '118px' }}>{formatClock(activity.duration)}</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
            <span style={{ fontSize: 24, letterSpacing: '0.16em', opacity: 0.65 }}>DISTANCE</span>
            <span style={{ fontSize: 64, fontWeight: 700, lineHeight: '96px' }}>
              {total.value} {total.unit}
            </span>
          </div>
        </div>
        <div style={{ height: 2, background: 'rgba(255,255,255,0.18)', margin: '14px 0 8px' }} />
        {legs.map((l, k) => {
          const n = legNumbers(scene, k);
          const small = l.kind === 'transition';
          return (
            <div key={l.label} style={{ display: 'flex', alignItems: 'center', height: small ? 60 : 90, fontSize: small ? 28 : 40, ...enter(5 + k * 3) }}>
              <div style={{ width: 12, height: small ? 12 : 48, borderRadius: 6, background: small ? 'rgba(255,255,255,0.6)' : LEG_COLORS[k], marginRight: 22 }} />
              <span style={{ width: 150, fontWeight: 700, letterSpacing: '0.06em' }}>{l.label}</span>
              <span style={{ width: 190, opacity: 0.8 }}>{small ? '' : `${n.distance.value} ${n.distance.unit}`}</span>
              <span style={{ width: 180, fontWeight: 700 }}>{n.time}</span>
              <span style={{ flexGrow: 1, textAlign: 'right', opacity: 0.8 }}>{n.pace ? `${n.pace.value} ${n.pace.unit}` : ''}</span>
            </div>
          );
        })}
      </div>
      {/* Strava's and Open-Meteo's credits: static, never animated. */}
      <div style={{ position: 'absolute', left: 0, right: 0, top: 1752, textAlign: 'center', fontSize: 28, fontWeight: 500, color: '#fff' }}>
        Made with endou · Powered by Strava
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 1794, textAlign: 'center', fontSize: 26, color: 'rgba(255,255,255,0.85)' }}>
        Weather by Open-Meteo
      </div>
    </>
  );
}

export const Story: React.FC<StoryProps> = ({ race, sky, night }) => {
  const frame = useCurrentFrame();
  const scene = useMemo(() => buildScene(race), [race]);
  const c = useMemo(() => conditions(race, sky, night), [race, sky, night]);
  const tags = useMemo(() => placeTags(scene, tagSpecs(scene)), [scene]);
  const labels = useMemo(() => placeNames(scene, tags), [scene, tags]);
  const v = scene.viewAt(frame);
  return (
    <AbsoluteFill style={{ backgroundColor: lookOf(c).sky[2], color: '#fff', fontFamily, overflow: 'hidden' }}>
      <Layer draw={drawSky} scene={scene} c={c} />
      <svg width={WIDTH} height={HEIGHT} style={{ position: 'absolute', left: 0, top: 0 }}>
        <Ground scene={scene} labels={labels} v={v} frame={frame} night={c.night} />
        <Marks scene={scene} v={v} frame={frame} />
        {/* Swim and run sit over the ride where they cross. */}
        {[2, 0, 4, 1, 3].map((k) => (
          <Leg key={k} scene={scene} v={v} k={k} frame={frame} />
        ))}
      </svg>
      <Layer draw={drawAir} scene={scene} c={c} />
      <Tags scene={scene} v={v} frame={frame} tags={tags} />
      <Header scene={scene} v={v} c={c} frame={frame} />
      <Live scene={scene} frame={frame} />
      <Totals scene={scene} frame={frame} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: 1858, textAlign: 'center', fontSize: 22, color: 'rgba(255,255,255,0.75)' }}>
        © OpenStreetMap
      </div>
    </AbsoluteFill>
  );
};
