// Theme access, type and small pieces shared by every story.

import { createContext, useContext, useMemo } from 'react';
import { Easing, interpolate } from 'remotion';
import { garminCredit, type Activity } from '@endou/core/model';
import { DEFAULT_MAX_HR, hrZoneColor } from '@endou/core/hrZones';
import { alpha, BODY_FONTS, casing, dim, FONTS, isLight, type Theme } from '@endou/core/story/themes';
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
 * or more prominent than our own name, and never animated, so this stays static at one size. Open-Meteo's
 * licence (CC BY 4.0) asks for a credit wherever its weather shows.
 */
export function SourceCredits({ activity, bottom }: { activity: Activity; bottom: number }) {
  const t = useTheme();
  const weather = useStoryWeather();
  const parts = [
    'Made with endou',
    activity.source.from === 'strava' ? 'Powered by Strava' : null,
    weather?.credit ?? null,
  ].filter(Boolean);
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
    </div>
  );
}

/** Top-to-bottom fade from the background colour, for panels laid over artwork. */
export function fade(t: Theme, direction: '180deg' | '0deg', stops: [number, number]) {
  return `linear-gradient(${direction}, ${t.bg} 0%, ${alpha(t.bg, 0.92)} ${stops[0]}%, ${alpha(t.bg, 0)} ${stops[1]}%)`;
}

// ---- background ----

/** The theme's background: gradient, optional glow and the dot texture, full frame. */
export function Backdrop({ opacity = 1, glowAt = [WIDTH / 2, 960] }: { opacity?: number; glowAt?: [number, number] }) {
  const t = useTheme();
  const ink = t.ink;
  const light = isLight(t);
  const a = light ? 0.09 : 0.07;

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
        {t.pattern === 'dots' && DOTS.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={2} fill={ink} opacity={a} />)}
      </g>
    </svg>
  );
}

/** The dot grid behind route stories. */
const DOTS: [number, number][] = [];
for (let y = 30; y < HEIGHT; y += 60) for (let x = 30; x < WIDTH; x += 60) DOTS.push([x, y]);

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
  const body = (
    <>
      <path {...base} stroke={under} strokeWidth={width * 2} />
      {core(width)}
    </>
  );
  return (
    <g>
      {body}
      {flash > 0 && <path {...base} stroke="#ffffff" strokeOpacity={flash} strokeWidth={width} />}
    </g>
  );
}
