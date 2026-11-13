// Theme access, type and small pieces shared by every story.

import { createContext, useContext, useMemo } from 'react';
import { Easing, interpolate } from 'remotion';
import { garminCredit, type Activity } from '@endou/core/model';
import { DEFAULT_MAX_HR, hrZoneColor } from '@endou/core/hrZones';
import { alpha, BODY_FONTS, casing, dim, FONTS, isLight, mix, type Theme } from '@endou/core/story/themes';
import { HEIGHT, WIDTH, type Beat } from '@endou/core/story/timeline';
import { weatherText, type Weather } from '@endou/core/weather';
import { WEATHER_ICONS, weatherIcon } from '@endou/core/weatherIcons';
import {
  DEFAULT_EFFECTS,
  lapEffect,
  poseStyle,
  totalsEffect,
  type LapEffect,
  type StoryEffects,
  type TotalsEffect,
} from '@endou/core/story/effects';

/** Left and right margin of every panel. */
export const SIDE = 72;

const ThemeContext = createContext<Theme | null>(null);
export const ThemeProvider = ThemeContext.Provider;

export function useTheme(): Theme {
  const t = useContext(ThemeContext);
  if (!t) throw new Error('Story rendered without a theme');
  return t;
}

const MaxHrContext = createContext(DEFAULT_MAX_HR);
export const MaxHrProvider = MaxHrContext.Provider;

/** Colour for a heart rate: its Garmin zone colour, or the theme's when there is no reading. */
export function useHrColor(): (hr: number | null | undefined) => string {
  const t = useTheme();
  const maxHr = useContext(MaxHrContext);
  return (hr) => (hr ? hrZoneColor(hr, maxHr) : t.hr);
}

const EffectsContext = createContext<{ laps: LapEffect; totals: TotalsEffect }>({
  laps: lapEffect(DEFAULT_EFFECTS.laps),
  totals: totalsEffect(DEFAULT_EFFECTS.totals),
});

/** The animation effects picked for this story: how laps land, how the totals card builds. */
export const useEffects = () => useContext(EffectsContext);

const WeatherContext = createContext<Weather | null>(null);

/** The weather during the activity, when the story shows it: outdoors only, and only while it is switched on. */
export const useStoryWeather = () => useContext(WeatherContext);

/** Every story's providers: its theme, the max heart rate its zones are drawn from, its effects and its weather. */
export function StoryProviders({
  theme,
  maxHr,
  effects = DEFAULT_EFFECTS,
  weather = null,
  children,
}: {
  theme: Theme;
  maxHr: number;
  effects?: StoryEffects;
  weather?: Weather | null;
  children: React.ReactNode;
}) {
  const picked = useMemo(
    () => ({ laps: lapEffect(effects.laps), totals: totalsEffect(effects.totals) }),
    [effects.laps, effects.totals],
  );
  return (
    <ThemeContext.Provider value={theme}>
      <MaxHrContext.Provider value={maxHr}>
        <EffectsContext.Provider value={picked}>
          <WeatherContext.Provider value={weather}>{children}</WeatherContext.Provider>
        </EffectsContext.Provider>
      </MaxHrContext.Provider>
    </ThemeContext.Provider>
  );
}

export type Weight = 'heavy' | 'bold' | 'medium';

export const displayFamily = (t: Theme) => `"${FONTS[t.font].family}", "Barlow Condensed", sans-serif`;
export const bodyFamily = (t: Theme) => `"${BODY_FONTS[t.body].family}", Inter, sans-serif`;
/** Display size for this theme's face; wide faces come out smaller so numbers keep their width. */
export const fs = (t: Theme, px: number) => Math.round(px * FONTS[t.font].scale);
export const weight = (t: Theme, w: Weight) => FONTS[t.font][w];

/** Display-face text style. Line height stays fixed so layouts do not move between themes. */
export function display(t: Theme, w: Weight, px: number, lineHeight?: number): React.CSSProperties {
  return {
    fontFamily: displayFamily(t),
    fontWeight: weight(t, w),
    fontSize: fs(t, px),
    lineHeight: lineHeight ? `${lineHeight}px` : undefined,
  };
}

/** SVG text attributes in the display face. */
export function svgDisplay(t: Theme, w: Weight, px: number) {
  return { fontFamily: displayFamily(t), fontWeight: weight(t, w), fontSize: fs(t, px) };
}

export function smallCaps(t: Theme): React.CSSProperties {
  return {
    fontFamily: bodyFamily(t),
    fontSize: 24,
    fontWeight: BODY_FONTS[t.body].strong,
    letterSpacing: '0.2em',
    color: dim(t, 0.6),
  };
}

/** Root style of a story: background, body face and ink. */
export function storyRoot(t: Theme): React.CSSProperties {
  return { backgroundColor: t.bg, fontFamily: bodyFamily(t), color: t.ink, overflow: 'hidden' };
}

export function Heart({ hr, frame, size }: { hr: number | null; frame: number; size: number }) {
  const hrColor = useHrColor();
  // Beat at the actual heart rate.
  const phase = ((frame / 30) * ((hr ?? 60) / 60)) % 1;
  const beat = 1 + 0.16 * Math.max(0, Math.sin(phase * Math.PI * 2)) ** 3;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" style={{ transform: `scale(${beat})` }}>
      <path
        d="M12 21s-7.5-4.6-10-9.4C.4 8.4 2.2 4.5 6 4.5c2.2 0 3.6 1.3 6 3.6 2.4-2.3 3.8-3.6 6-3.6 3.8 0 5.6 3.9 4 7.1C19.5 16.4 12 21 12 21z"
        fill={hrColor(hr)}
      />
    </svg>
  );
}

export function Stat({
  label,
  value,
  unit,
  color,
  style,
}: {
  label: string;
  value: string;
  unit: string;
  color?: string;
  style: React.CSSProperties;
}) {
  const t = useTheme();
  return (
    <div style={style}>
      <div style={smallCaps(t)}>{label}</div>
      <div style={{ ...display(t, 'bold', 96, 100), color: color ?? t.ink, whiteSpace: 'nowrap' }}>
        {value}
        <span style={{ ...display(t, 'medium', 40), color: dim(t, 0.6), marginLeft: 10 }}>{unit}</span>
      </div>
    </div>
  );
}

/** Frames the 5-second story's closing card takes to fade in. */
export const CARD_FADE = 60;

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

type Entrance = { opacity: number; transform?: string; transformOrigin?: string };

/**
 * Entrances on a totals card, `frame` frames after it arrives, in the picked totals effect: items come in one
 * after another and numbers count up, or on the 5-second card everything comes in together, slowly, at its
 * final value. `cover` is the card's background over whatever was on screen before it.
 */
export function cardEntrances(frame: number, beat: Beat, effect: TotalsEffect = totalsEffect(DEFAULT_EFFECTS.totals)) {
  if (beat === 'card') {
    const v = interpolate(frame, [0, CARD_FADE], [0, 1], { ...clamp, easing: Easing.inOut(Easing.quad) });
    const style = poseStyle(effect.pose(v));
    return {
      cover: 1,
      countUp: (_delay: number) => 1,
      appear: (_delay: number): Entrance => style,
    };
  }
  return {
    cover: interpolate(frame, [0, 10], [0, 1], clamp),
    countUp: (delay: number) =>
      effect.count > 0
        ? interpolate(frame, [delay, delay + effect.count], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) })
        : 1,
    appear: (delay: number): Entrance =>
      poseStyle(effect.pose(interpolate(frame, [delay, delay + effect.frames], [0, 1], clamp))),
  };
}

/** cardEntrances in the story's own totals effect. */
export function useCardEntrances(frame: number, beat: Beat) {
  return cardEntrances(frame, beat, useEffects().totals);
}

/**
 * "Garmin Forerunner 965" under the title, for Garmin-recorded Strava activities. Garmin requires
 * it on every exported frame, next to the heading and never animated, so render it unconditionally.
 */
export function DeviceCredit({ activity, style }: { activity: Activity; style?: React.CSSProperties }) {
  const t = useTheme();
  const credit = garminCredit(activity.source);
  if (!credit) return null;
  return (
    <div style={{ ...smallCaps(t), fontSize: 24, letterSpacing: '0.12em', color: dim(t, 0.65), ...style }}>
      {credit.toUpperCase()}
    </div>
  );
}

/** "18°C · WIND 12 KM/H NW" after the sky's icon, in the credit's small caps. */
export function WeatherBadge({ weather, style }: { weather: Weather; style?: React.CSSProperties }) {
  const t = useTheme();
  const text = weatherText(weather);
  return (
    <div
      style={{
        ...smallCaps(t),
        fontSize: 24,
        letterSpacing: '0.12em',
        color: dim(t, 0.65),
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        whiteSpace: 'nowrap',
        ...style,
      }}
    >
      <svg width={40} height={40} viewBox="0 0 256 256" style={{ flex: 'none', margin: '-3px 0' }}>
        <path d={WEATHER_ICONS[weatherIcon(weather)]} fill={t.ink} />
      </svg>
      <span style={{ color: t.ink }}>{text.temp}</span>
      <span>· {text.wind}</span>
    </div>
  );
}

/**
 * The row under every story's title: the Garmin credit on the left, and on outdoor stories the weather across
 * from it, dropping to a line of its own rather than crowd the credit. The credit never animates;
 * `weatherStyle` can bring the weather in with the card around it.
 */
export function CreditRow({
  activity,
  style,
  weatherStyle,
}: {
  activity: Activity;
  style?: React.CSSProperties;
  weatherStyle?: React.CSSProperties;
}) {
  const weather = useStoryWeather();
  if (!weather) return <DeviceCredit activity={activity} style={style} />;
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 24, rowGap: 4, ...style }}>
      <DeviceCredit activity={activity} />
      <WeatherBadge weather={weather} style={{ marginLeft: 'auto', ...weatherStyle }} />
    </div>
  );
}

/**
 * Closing-card credit. Strava's brand guidelines allow the plain-text "Powered by Strava", no larger
 * or more prominent than our own name, and never animated, so this stays static at one size. The weather
 * source's credit, when the story shows its weather, goes on a line of its own underneath.
 */
export function SourceCredits({ activity, bottom }: { activity: Activity; bottom: number }) {
  const t = useTheme();
  const credit = useStoryWeather()?.credit;
  const parts = ['Made with endou', activity.source.from === 'strava' ? 'Powered by Strava' : null].filter(Boolean);
  return (
    <div
      style={{
        position: 'absolute',
        left: SIDE,
        right: SIDE,
        bottom,
        textAlign: 'center',
        fontSize: 24,
        lineHeight: '36px',
        color: dim(t, 0.6),
      }}
    >
      {parts.join(' · ')}
      {credit && <div style={{ fontSize: 22, lineHeight: '30px', color: dim(t, 0.5) }}>{credit}</div>}
    </div>
  );
}

/** Top-to-bottom fade from the background colour, for panels laid over artwork. */
export function fade(t: Theme, direction: '180deg' | '0deg', stops: [number, number]) {
  return `linear-gradient(${direction}, ${t.bg} 0%, ${alpha(t.bg, 0.92)} ${stops[0]}%, ${alpha(t.bg, 0)} ${stops[1]}%)`;
}

// ---- background ----

/** Small seeded random so textures are the same on every frame and every export. */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** The theme's background: gradient, optional glow and texture, full frame. */
export function Backdrop({
  frame,
  opacity = 1,
  glowAt = [WIDTH / 2, 960],
}: {
  frame: number;
  opacity?: number;
  glowAt?: [number, number];
}) {
  const t = useTheme();
  const ink = t.ink;
  const light = isLight(t);
  const a = light ? 0.09 : 0.07;
  const shapes = useMemo(() => texture(t), [t]);
  const drift = frame * 0.6;

  return (
    <svg width={WIDTH} height={HEIGHT} style={{ position: 'absolute', inset: 0 }}>
      <defs>
        <linearGradient id="bk-bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={t.bg} />
          <stop offset="100%" stopColor={t.bg2} />
        </linearGradient>
        <radialGradient id="bk-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={t.accent} stopOpacity={light ? 0.18 : 0.28} />
          <stop offset="100%" stopColor={t.accent} stopOpacity={0} />
        </radialGradient>
      </defs>
      {t.bg2 !== t.bg && <rect width={WIDTH} height={HEIGHT} fill="url(#bk-bg)" />}
      {t.glow && <ellipse cx={glowAt[0]} cy={glowAt[1]} rx={620} ry={720} fill="url(#bk-glow)" opacity={opacity} />}
      <g opacity={opacity}>
        {t.pattern === 'dots' &&
          shapes.dots.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={2} fill={ink} opacity={a} />)}
        {t.pattern === 'grid' && <path d={shapes.grid} stroke={ink} strokeOpacity={a} strokeWidth={2} fill="none" />}
        {t.pattern === 'lines' && <path d={shapes.lines} stroke={ink} strokeOpacity={a} strokeWidth={2} fill="none" />}
        {t.pattern === 'scanlines' && (
          <path d={shapes.scan} stroke={ink} strokeOpacity={a * 0.55} strokeWidth={2} fill="none" />
        )}
        {t.pattern === 'diagonal' && <path d={shapes.diagonal} fill={ink} opacity={a * 0.7} />}
        {t.pattern === 'rings' &&
          shapes.rings.map((r) => (
            <circle
              key={r}
              cx={WIDTH / 2}
              cy={960}
              r={r + ((drift * 0.5) % 70)}
              fill="none"
              stroke={ink}
              strokeOpacity={a}
              strokeWidth={2}
            />
          ))}
        {t.pattern === 'topo' &&
          shapes
            .topo(frame)
            .map((d, i) => <path key={i} d={d} fill="none" stroke={ink} strokeOpacity={a * 1.1} strokeWidth={2} />)}
        {t.pattern === 'waves' &&
          shapes
            .waves(frame)
            .map((d, i) => <path key={i} d={d} fill="none" stroke={ink} strokeOpacity={a * 1.2} strokeWidth={3} />)}
        {t.pattern === 'halftone' &&
          shapes.halftone.map(([x, y, r], i) => (
            <circle key={i} cx={x} cy={y} r={r} fill={t.accent} opacity={light ? 0.22 : 0.16} />
          ))}
        {t.pattern === 'sunburst' && (
          <g transform={`rotate(${frame * 0.05} ${WIDTH / 2} 1320)`}>
            <path d={shapes.sunburst} fill={ink} opacity={a * 0.8} />
          </g>
        )}
        {t.pattern === 'stars' &&
          shapes.stars.map(([x, y, r, ph], i) => (
            <circle
              key={i}
              cx={x}
              cy={y}
              r={r}
              fill={ink}
              opacity={0.15 + 0.35 * (0.5 + 0.5 * Math.sin(frame * 0.12 + ph))}
            />
          ))}
        {t.pattern === 'confetti' &&
          shapes.confetti.map(([x, y, rot, c], i) => (
            <rect
              key={i}
              x={-14}
              y={-5}
              width={28}
              height={10}
              rx={5}
              fill={t.palette[c % t.palette.length]}
              opacity={light ? 0.45 : 0.35}
              transform={`translate(${x} ${(y + drift * (0.4 + (c % 3) * 0.2)) % (HEIGHT + 40)}) rotate(${rot + frame * (c % 2 ? 1 : -1)})`}
            />
          ))}
        {t.pattern === 'polka' &&
          shapes.polka.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={30} fill={t.palette[0]} opacity={0.16} />)}
        {t.pattern === 'frame' && (
          <>
            <rect
              x={36}
              y={36}
              width={WIDTH - 72}
              height={HEIGHT - 72}
              fill="none"
              stroke={ink}
              strokeOpacity={0.35}
              strokeWidth={3}
            />
            <rect
              x={50}
              y={50}
              width={WIDTH - 100}
              height={HEIGHT - 100}
              fill="none"
              stroke={ink}
              strokeOpacity={0.15}
              strokeWidth={2}
            />
          </>
        )}
      </g>
    </svg>
  );
}

function texture(t: Theme) {
  const rnd = seeded(t.id.length * 7919 + t.name.charCodeAt(0));
  const dots: [number, number][] = [];
  for (let y = 30; y < HEIGHT; y += 60) for (let x = 30; x < WIDTH; x += 60) dots.push([x, y]);
  let grid = '';
  for (let x = 0; x <= WIDTH; x += 90) grid += `M${x} 0V${HEIGHT}`;
  for (let y = 0; y <= HEIGHT; y += 90) grid += `M0 ${y}H${WIDTH}`;
  let lines = '';
  for (let y = 24; y < HEIGHT; y += 48) lines += `M0 ${y}H${WIDTH}`;
  let scan = '';
  for (let y = 0; y < HEIGHT; y += 8) scan += `M0 ${y}H${WIDTH}`;
  let diagonal = '';
  for (let x = -HEIGHT; x < WIDTH; x += 90)
    diagonal += `M${x} ${HEIGHT}L${x + HEIGHT} 0L${x + HEIGHT + 36} 0L${x + 36} ${HEIGHT}Z`;
  const rings = Array.from({ length: 16 }, (_, i) => 60 + i * 70);
  const contour = (frame: number, amp: number, gap: number, speed: number) => {
    const out: string[] = [];
    for (let k = 0, y0 = 40; y0 < HEIGHT + 40; y0 += gap, k++) {
      let d = '';
      for (let x = -20; x <= WIDTH + 20; x += 30) {
        const y = y0 + amp * Math.sin(x / 170 + k * 0.9 + frame * speed) + amp * 0.5 * Math.sin(x / 61 + k * 2.3);
        d += `${x === -20 ? 'M' : 'L'}${x} ${y.toFixed(1)}`;
      }
      out.push(d);
    }
    return out;
  };
  const halftone: [number, number, number][] = [];
  for (let y = 20, row = 0; y < HEIGHT; y += 36, row++)
    for (let x = row % 2 ? 38 : 20; x < WIDTH; x += 36) {
      const r = 15 * Math.max(0, (y - HEIGHT * 0.45) / (HEIGHT * 0.55)) ** 1.4;
      if (r > 0.8) halftone.push([x, y, r]);
    }
  let sunburst = '';
  for (let i = 0; i < 36; i += 2) {
    const a0 = (i / 36) * Math.PI * 2;
    const a1 = ((i + 1) / 36) * Math.PI * 2;
    const R = 2400;
    sunburst += `M${WIDTH / 2} 1320L${WIDTH / 2 + R * Math.cos(a0)} ${1320 + R * Math.sin(a0)}L${WIDTH / 2 + R * Math.cos(a1)} ${1320 + R * Math.sin(a1)}Z`;
  }
  const stars = Array.from(
    { length: 150 },
    () => [rnd() * WIDTH, rnd() * HEIGHT, 1 + rnd() * 2.2, rnd() * 6.28] as [number, number, number, number],
  );
  const confetti = Array.from(
    { length: 55 },
    (_, i) => [rnd() * WIDTH, rnd() * HEIGHT, rnd() * 360, i] as [number, number, number, number],
  );
  const polka: [number, number][] = [];
  for (let y = 40, row = 0; y < HEIGHT + 60; y += 130, row++)
    for (let x = row % 2 ? 105 : 40; x < WIDTH + 60; x += 130) polka.push([x, y]);
  return {
    dots,
    grid,
    lines,
    scan,
    diagonal,
    rings,
    topo: (frame: number) => contour(frame, 26, 64, 0.004),
    waves: (frame: number) => contour(frame, 14, 56, 0.05),
    halftone,
    sunburst,
    stars,
    confetti,
    polka,
  };
}

// ---- routes ----

/** One route path drawn in the theme's route style. `width` is the core line. */
export function RouteStroke({
  d,
  color,
  width,
  flash = 0,
  scaleFree = false,
}: {
  d: string;
  color: string;
  width: number;
  /** 0..1 white flash over the core, as a piece lands. */
  flash?: number;
  /** Keep stroke widths in screen pixels inside a scaled group. */
  scaleFree?: boolean;
}) {
  const t = useTheme();
  if (!d) return null;
  const base = {
    d,
    fill: 'none',
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    vectorEffect: scaleFree ? 'non-scaling-stroke' : undefined,
  } as const;
  const under = casing(t);
  const core = (w: number, extra?: React.SVGProps<SVGPathElement>) => (
    <path {...base} stroke={color} strokeWidth={w} {...extra} />
  );
  let body: React.ReactNode;
  switch (t.route) {
    case 'glow':
      body = (
        <>
          {core(width * 4.4, { strokeOpacity: 0.1 })}
          {core(width * 2.6, { strokeOpacity: 0.22 })}
          {core(width)}
          <path
            {...base}
            stroke={mix(color, '#ffffff', 0.7)}
            strokeWidth={Math.max(2, width * 0.32)}
            strokeOpacity={0.9}
          />
        </>
      );
      break;
    case 'outline':
      body = (
        <>
          <path {...base} stroke={t.ink} strokeWidth={width * 1.9} />
          {core(width)}
        </>
      );
      break;
    case 'dashed':
      body = (
        <>
          {core(width * 0.9, { strokeOpacity: 0.22 })}
          {core(width, { strokeDasharray: `${width * 1.6} ${width * 1.5}` })}
        </>
      );
      break;
    case 'double':
      body = (
        <>
          <path {...base} stroke={under} strokeWidth={width * 2.6} />
          {core(width * 1.8)}
          <path {...base} stroke={t.bg} strokeWidth={width * 0.55} />
        </>
      );
      break;
    case 'chunky':
      body = (
        <>
          <path {...base} stroke={under} strokeWidth={width * 2.8} />
          {core(width * 1.75)}
        </>
      );
      break;
    case 'marker':
      body = core(width * 2, { strokeOpacity: 0.8 });
      break;
    default:
      body = (
        <>
          <path {...base} stroke={under} strokeWidth={width * 2} />
          {core(width)}
        </>
      );
  }
  return (
    <g>
      {body}
      {flash > 0 && <path {...base} stroke="#ffffff" strokeOpacity={flash} strokeWidth={width} />}
    </g>
  );
}
