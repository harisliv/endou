// Story themes: colours, type, background and route treatment, picked per sport.
// Plain data and colour maths only, so a native app can share the catalogue.

export type ThemeFamily = 'run' | 'bike' | 'swim' | 'track' | 'treadmill' | 'indoor' | 'pool';

export type FontId = 'barlow';
export type BodyId = 'inter';

export type FontMeta = {
  family: string;
  heavy: number;
  bold: number;
  medium: number;
  /** Size multiplier, measured so the widest header (TRIATHLON and a 1:52:08 clock) still fits. */
  scale: number;
};

export const FONTS: Record<FontId, FontMeta> = {
  barlow: { family: 'Barlow Condensed', heavy: 800, bold: 700, medium: 500, scale: 1 },
};

export const BODY_FONTS: Record<BodyId, { family: string; regular: number; strong: number }> = {
  inter: { family: 'Inter', regular: 400, strong: 600 },
};

/** Texture drawn behind the story. */
export type Pattern = 'plain' | 'dots';

/** How route pieces and lines are stroked. */
export type RouteStyle = 'solid';

/** Street-map colours, one per kind of ground, water, building and road the map draws. */
export type MapColors = {
  land: string;
  urban: string;
  industrial: string;
  farmland: string;
  grass: string;
  wood: string;
  park: string;
  pitch: string;
  sand: string;
  wetland: string;
  ice: string;
  water: string;
  building: string;
  buildingEdge: string;
  path: string;
  rail: string;
  road: string;
  roadCasing: string;
  roadMajor: string;
  roadMajorCasing: string;
  motorway: string;
  motorwayCasing: string;
};

export type Theme = {
  id: string;
  name: string;
  family: ThemeFamily;
  /**
   * Route families: pieces flying together over the map, or the wireframe (the 3D switch): the route
   * lifted into 3D by its altitude over a ground grid, with no map.
   */
  layout: 'pieces' | 'wire';
  /** Lap views: flat line figures. */
  scene: 'minimal';
  /**
   * Flat line figures: stroke weight, how the lap line is drawn, and the blue of the swim's water line,
   * picked per theme so it reads on the background.
   */
  line?: { weight: number; ground: 'solid' | 'dashed' | 'dots'; water: string };
  bg: string;
  /** Bottom of the background gradient. */
  bg2: string;
  ink: string;
  accent: string;
  /** Split colours, cycled for pieces. */
  palette: string[];
  hr: string;
  font: FontId;
  body: BodyId;
  pattern: Pattern;
  route: RouteStyle;
  /** A soft accent glow behind the artwork. */
  glow: boolean;
};

// ---- colour maths ----

function rgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  return [0, 2, 4].map((o) => parseInt(full.slice(o, o + 2), 16)) as [number, number, number];
}

export function alpha(hex: string, a: number): string {
  const [r, g, b] = rgb(hex);
  return `rgba(${r},${g},${b},${Math.round(a * 1000) / 1000})`;
}

export function mix(a: string, b: string, u: number): string {
  const pa = rgb(a);
  const pb = rgb(b);
  return `#${pa.map((v, k) => Math.round(v + (pb[k] - v) * u).toString(16).padStart(2, '0')).join('')}`;
}

/** Relative luminance, 0 (black) to 1 (white). */
export function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export const isLight = (t: Theme) => luminance(t.bg) > 0.4;

/** Ink at some strength, for secondary text and hairlines. */
export const dim = (t: Theme, a: number) => alpha(t.ink, a);

/** The dark (or, on light themes, paper) band under a route so it lifts off the background. */
export const casing = (t: Theme) => (isLight(t) ? t.bg : mix(t.bg, '#000000', 0.6));

/** Text colour that reads on a filled `color` badge. */
export const onColor = (color: string) => (luminance(color) > 0.35 ? '#0b0f17' : '#ffffff');

/** A colour from the palette ramp, 0 slow to 1 fast. */
export function ramp(t: Theme, u: number): string {
  const p = t.palette;
  if (p.length === 1) return p[0];
  const x = Math.min(1, Math.max(0, u)) * (p.length - 1);
  const i = Math.min(p.length - 2, Math.floor(x));
  return mix(p[i], p[i + 1], x - i);
}

// Real-map colours, by day and by night, so every route story sits on a map that looks like the place.
const DAY_MAP: MapColors = {
  land: '#f3f0ea',
  urban: '#ebe7df',
  industrial: '#e6e1e4',
  farmland: '#eef0d8',
  grass: '#d9ecc5',
  wood: '#c4dfae',
  park: '#cde8b8',
  pitch: '#bfe3ad',
  sand: '#f3e6c1',
  wetland: '#d3e7d6',
  ice: '#f4f8fb',
  water: '#a6d1ef',
  building: '#dcd5cb',
  buildingEdge: '#cbc2b5',
  path: '#a99f90',
  rail: '#b3aea7',
  road: '#ffffff',
  roadCasing: '#d5cfc5',
  roadMajor: '#fdeaa6',
  roadMajorCasing: '#e1c679',
  motorway: '#f8c88a',
  motorwayCasing: '#d6a15b',
};
const NIGHT_MAP: MapColors = {
  land: '#1a1e25',
  urban: '#1f232b',
  industrial: '#22232b',
  farmland: '#1c231d',
  grass: '#1a281f',
  wood: '#16271c',
  park: '#192d20',
  pitch: '#1c3424',
  sand: '#2a2720',
  wetland: '#18282a',
  ice: '#262b33',
  water: '#0e2b45',
  building: '#2a2f39',
  buildingEdge: '#333946',
  path: '#4b5262',
  rail: '#3d4350',
  road: '#363d4b',
  roadCasing: '#13161c',
  roadMajor: '#4a5163',
  roadMajorCasing: '#14171d',
  motorway: '#5e5440',
  motorwayCasing: '#15151a',
};
/** How far the map leans towards the theme's background, so it still belongs to the theme. */
const MAP_TINT = 0.12;

/** Street-map colours that sit under this theme: natural colours, day or night by the theme's brightness. */
export function mapColors(t: Theme): MapColors {
  const base = isLight(t) ? DAY_MAP : NIGHT_MAP;
  return Object.fromEntries(Object.entries(base).map(([k, c]) => [k, mix(c, t.bg, MAP_TINT)])) as MapColors;
}

// ---- catalogue ----
// One look, Afterglow, for every story: the route pieces for run, ride and swim routes (the 3D switch turns it
// into the wireframe), the line figures for the lap views.

const SPECTRUM = ['#ff5d73', '#ffb547', '#c6f432', '#2ee6a6', '#4cc9f0', '#6c8cff', '#b47cff', '#ff7ad9'];

const AFTERGLOW = {
  name: 'Afterglow',
  bg: '#0b0f17',
  bg2: '#0b0f17',
  ink: '#ffffff',
  accent: '#a78bfa',
  hr: '#f43f5e',
  font: 'barlow',
  body: 'inter',
  route: 'solid',
  glow: false,
} as const;

const route = (family: ThemeFamily): Theme => ({
  ...AFTERGLOW,
  id: `${family}-afterglow`,
  family,
  layout: 'pieces',
  scene: 'minimal',
  palette: SPECTRUM,
  pattern: 'dots',
});

const lap = (family: ThemeFamily): Theme => ({
  ...AFTERGLOW,
  id: `${family}-afterglow`,
  family,
  layout: 'pieces',
  scene: 'minimal',
  palette: [AFTERGLOW.accent],
  hr: AFTERGLOW.ink,
  pattern: 'plain',
  line: { weight: 9, ground: 'solid', water: '#3aa8ff' },
});

export const THEMES: Record<ThemeFamily, Theme[]> = {
  run: [route('run')],
  bike: [route('bike')],
  swim: [route('swim')],
  track: [lap('track')],
  treadmill: [lap('treadmill')],
  indoor: [lap('indoor')],
  pool: [lap('pool')],
};

const BY_ID = new Map(Object.values(THEMES).flat().map((t) => [t.id, t]));

/** The theme with this id when it belongs to the family, else the family's first. */
export function themeFor(family: ThemeFamily, id: string | undefined): Theme {
  const t = id ? BY_ID.get(id) : undefined;
  return t && t.family === family ? t : THEMES[family][0];
}
