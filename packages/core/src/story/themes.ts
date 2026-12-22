// Story themes: colours, type, background and route treatment, picked per sport.
// Plain data and colour maths only, so a native app can share the catalogue.

export type ThemeFamily = 'run' | 'bike' | 'swim' | 'track' | 'treadmill' | 'indoor' | 'pool';

export type FontId =
  | 'barlow' | 'anton' | 'bebas' | 'oswald' | 'archivo' | 'grotesk' | 'playfair' | 'dmserif' | 'rubikmono' | 'bungee'
  | 'pixel' | 'marker' | 'jetbrains' | 'fraunces' | 'syne' | 'righteous' | 'bangers' | 'chakra' | 'orbitron' | 'fredoka'
  | 'unbounded' | 'spacemono' | 'teko' | 'staatliches' | 'instrument' | 'rajdhani' | 'luckiest' | 'caveat';
export type BodyId = 'inter' | 'grotesk' | 'mono' | 'serif' | 'rounded';

export type FontMeta = {
  family: string;
  /** Weights the face ships; single-weight display faces use the same one three times. */
  heavy: number;
  bold: number;
  medium: number;
  /** Size multiplier, measured so the widest header (TRIATHLON and a 1:52:08 clock) still fits. */
  scale: number;
};

export const FONTS: Record<FontId, FontMeta> = {
  barlow: { family: 'Barlow Condensed', heavy: 800, bold: 700, medium: 500, scale: 1 },
  anton: { family: 'Anton', heavy: 400, bold: 400, medium: 400, scale: 1 },
  bebas: { family: 'Bebas Neue', heavy: 400, bold: 400, medium: 400, scale: 1.08 },
  oswald: { family: 'Oswald', heavy: 700, bold: 600, medium: 500, scale: 1 },
  archivo: { family: 'Archivo Black', heavy: 400, bold: 400, medium: 400, scale: 0.72 },
  grotesk: { family: 'Space Grotesk', heavy: 700, bold: 700, medium: 500, scale: 0.87 },
  playfair: { family: 'Playfair Display', heavy: 900, bold: 800, medium: 600, scale: 0.81 },
  dmserif: { family: 'DM Serif Display', heavy: 400, bold: 400, medium: 400, scale: 0.91 },
  rubikmono: { family: 'Rubik Mono One', heavy: 400, bold: 400, medium: 400, scale: 0.55 },
  bungee: { family: 'Bungee', heavy: 400, bold: 400, medium: 400, scale: 0.72 },
  pixel: { family: 'Press Start TwoP', heavy: 400, bold: 400, medium: 400, scale: 0.46 },
  marker: { family: 'Permanent Marker', heavy: 400, bold: 400, medium: 400, scale: 0.84 },
  jetbrains: { family: 'JetBrains Mono', heavy: 800, bold: 700, medium: 500, scale: 0.78 },
  fraunces: { family: 'Fraunces', heavy: 900, bold: 700, medium: 500, scale: 0.73 },
  syne: { family: 'Syne', heavy: 800, bold: 700, medium: 500, scale: 0.57 },
  righteous: { family: 'Righteous', heavy: 400, bold: 400, medium: 400, scale: 0.86 },
  bangers: { family: 'Bangers', heavy: 400, bold: 400, medium: 400, scale: 1 },
  chakra: { family: 'Chakra Petch', heavy: 700, bold: 600, medium: 500, scale: 0.88 },
  orbitron: { family: 'Orbitron', heavy: 900, bold: 700, medium: 500, scale: 0.69 },
  fredoka: { family: 'Fredoka', heavy: 700, bold: 600, medium: 500, scale: 0.91 },
  unbounded: { family: 'Unbounded', heavy: 900, bold: 700, medium: 500, scale: 0.62 },
  spacemono: { family: 'Space Mono', heavy: 700, bold: 700, medium: 400, scale: 0.76 },
  teko: { family: 'Teko', heavy: 700, bold: 600, medium: 500, scale: 1.1 },
  staatliches: { family: 'Staatliches', heavy: 400, bold: 400, medium: 400, scale: 1.08 },
  instrument: { family: 'Instrument Serif', heavy: 400, bold: 400, medium: 400, scale: 1.1 },
  rajdhani: { family: 'Rajdhani', heavy: 700, bold: 700, medium: 500, scale: 1 },
  luckiest: { family: 'Luckiest Guy', heavy: 400, bold: 400, medium: 400, scale: 0.93 },
  caveat: { family: 'Caveat', heavy: 700, bold: 700, medium: 500, scale: 1.08 },
};

export const BODY_FONTS: Record<BodyId, { family: string; regular: number; strong: number }> = {
  inter: { family: 'Inter', regular: 400, strong: 600 },
  grotesk: { family: 'Space Grotesk', regular: 400, strong: 600 },
  mono: { family: 'JetBrains Mono', regular: 400, strong: 600 },
  serif: { family: 'Fraunces', regular: 400, strong: 600 },
  rounded: { family: 'Fredoka', regular: 400, strong: 600 },
};

/** Texture drawn behind the story. */
export type Pattern =
  | 'plain' | 'dots' | 'grid' | 'lines' | 'diagonal' | 'rings' | 'topo' | 'halftone' | 'sunburst' | 'waves'
  | 'scanlines' | 'stars' | 'confetti' | 'frame' | 'polka';

/** How route pieces and lines are stroked. */
export type RouteStyle = 'solid' | 'glow' | 'outline' | 'dashed' | 'double' | 'chunky' | 'marker';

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

/** The cartoon indoor-ride room. */
export type RoomDecor = {
  wall: string;
  /** Lower wall panel; same as wall for none. */
  wainscot: string;
  floor: string;
  window: 'day' | 'sunset' | 'night' | 'rain' | 'snow' | 'city';
  wallArt: 'peak' | 'stripes' | 'sun' | 'neon' | 'pegboard';
  /** Text of the neon sign, when wallArt is neon. */
  neon?: string;
  plants: 0 | 1 | 3;
  fan: boolean;
  lamp: boolean;
  lights: boolean;
  disco: boolean;
  rug: string | null;
  bike: string;
  kit: string;
  helmet: string;
  skin: string;
};

export type PoolProp = 'duck' | 'ring' | 'flamingo' | 'umbrella' | 'palm' | 'lounger' | 'ladder' | 'lights' | 'leaves' | 'snow' | 'ducks';

/** The cartoon pool, seen from above. */
export type PoolDecor = {
  deck: string;
  deckKind: 'tile' | 'wood' | 'sand' | 'grass' | 'concrete';
  edge: [string, string];
  water: [string, string];
  ropes: [string, string];
  cap: string;
  night: boolean;
  props: PoolProp[];
};

export type Theme = {
  id: string;
  name: string;
  family: ThemeFamily;
  /**
   * Route families: pieces flying together over the map, the route drawn split by split on it,
   * or a 3D route as a wireframe or a sculpted Prism ribbon.
   */
  layout: 'pieces' | 'map' | 'wire' | 'prism' | 'atlas';
  /** Lap views: flat line figures, the cartoon scenes, or the original chart and stadium views. */
  scene: 'minimal' | 'cartoon' | 'classic';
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
  /** Split colours: cycled for pieces, blended slow to fast on the map. */
  palette: string[];
  hr: string;
  font: FontId;
  body: BodyId;
  pattern: Pattern;
  route: RouteStyle;
  /** A soft accent glow behind the artwork. */
  glow: boolean;
  room?: RoomDecor;
  pool?: PoolDecor;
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

const P = {
  spectrum: ['#ff5d73', '#ffb547', '#c6f432', '#2ee6a6', '#4cc9f0', '#6c8cff', '#b47cff', '#ff7ad9'],
  speed: ['#4f7cff', '#9b5cff', '#ff4fa0', '#ff8a3d', '#ffd84d'],
  neon: ['#ff2bd6', '#00f0ff', '#faff00', '#7dff3a', '#ff7a00', '#9d4dff'],
  sunset: ['#ff6b35', '#f7c548', '#ff3c6e', '#c33cff', '#ffa07a', '#ffd23f'],
  ocean: ['#00b4d8', '#48cae4', '#90e0ef', '#0077b6', '#56e1c6', '#a3f7ff'],
  riso: ['#ff48b0', '#0078bf', '#ffe800', '#00a95c', '#ff6c2f', '#765ba7'],
  fire: ['#ff2a00', '#ff6a00', '#ffa600', '#ffd000', '#ff3d6e'],
  vapor: ['#ff71ce', '#01cdfe', '#05ffa1', '#b967ff', '#fffb96'],
  gold: ['#d4af37', '#f4e4a1', '#b8860b', '#fff1c1', '#e6c35c'],
  bauhaus: ['#e63946', '#1d3557', '#f4a261', '#2a9d8f', '#e9c46a'],
  tropic: ['#06d6a0', '#ffd166', '#ef476f', '#118ab2', '#f78c6b'],
  matcha: ['#606c38', '#bc6c25', '#283618', '#dda15e', '#7f9a4e'],
  forest: ['#95d5b2', '#ffd166', '#52b788', '#f4a261', '#d8f3dc'],
  aurora: ['#00ffa3', '#00d1ff', '#a259ff', '#7cffcb', '#4dfff3'],
  pico: ['#ff004d', '#ffa300', '#ffec27', '#00e436', '#29adff', '#ff77a8'],
  pastel: ['#ff8fa3', '#5ec8e5', '#ffb703', '#8ac926', '#c77dff', '#ff7b54'],
  ice: ['#0b2545', '#3e7cb1', '#ef476f', '#13315c', '#81a4cd'],
  lavender: ['#c8b6ff', '#ffd6ff', '#bbd0ff', '#e7c6ff', '#b8c0ff'],
  sakura: ['#ff5d8f', '#c9184a', '#ff8fab', '#a4133c', '#ffb3c6'],
  earth: ['#c2410c', '#78350f', '#ea580c', '#9a3412', '#d97706'],
  solar: ['#b58900', '#cb4b16', '#dc322f', '#d33682', '#6c71c4', '#268bd2', '#2aa198', '#859900'],
  nord: ['#88c0d0', '#a3be8c', '#ebcb8b', '#bf616a', '#b48ead', '#81a1c1'],
  biolume: ['#00f5d4', '#00bbf9', '#9b5de5', '#f15bb5', '#fee440'],
  ember: ['#f97316', '#fdba74', '#ea580c', '#fed7aa', '#fb923c'],
};

type Spec = Partial<Theme> & Pick<Theme, 'name' | 'bg' | 'ink' | 'palette' | 'font' | 'pattern' | 'route'>;

function make(family: ThemeFamily, specs: Spec[]): Theme[] {
  return specs.map((s) => ({
    id: `${family}-${s.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    family,
    layout: 'pieces',
    scene: 'cartoon',
    bg2: s.bg,
    accent: s.palette[0],
    hr: '#f43f5e',
    body: 'inter',
    glow: false,
    ...s,
  }));
}

/** Wireframe themes, the same in every route family: thin lines on dark or paper, nothing else. */
const WIRE: Spec[] = [
  { name: 'Wireframe', layout: 'wire', bg: '#04060b', ink: '#e6f1ff', palette: ['#00e5ff', '#7df9ff', '#a78bfa', '#ff4fd8'], font: 'orbitron', body: 'grotesk', pattern: 'plain', route: 'glow' },
  { name: 'Hologram', layout: 'wire', bg: '#01080a', bg2: '#06262c', ink: '#d7fff9', palette: P.aurora, font: 'chakra', body: 'grotesk', pattern: 'plain', route: 'glow', glow: true },
  { name: 'Vector', layout: 'wire', bg: '#0a0a0a', ink: '#f5f5f5', palette: ['#ffffff', '#ff3b30'], font: 'jetbrains', body: 'mono', pattern: 'plain', route: 'solid' },
  { name: 'Drafting Table', layout: 'wire', bg: '#f3f1ec', ink: '#141414', palette: ['#141414', '#ff4f00'], font: 'grotesk', body: 'grotesk', pattern: 'plain', route: 'solid' },
];

const RUN = make('run', [
  { name: 'Afterglow', bg: '#0b0f17', ink: '#ffffff', accent: '#a78bfa', palette: P.spectrum, font: 'barlow', pattern: 'dots', route: 'solid' },
  { name: 'Street Map', layout: 'map', bg: '#0b0f17', ink: '#ffffff', accent: '#a78bfa', palette: P.speed, font: 'barlow', pattern: 'plain', route: 'solid' },
  { name: 'Neon Night', bg: '#07010f', bg2: '#1a0333', ink: '#ffffff', palette: P.neon, font: 'chakra', pattern: 'grid', route: 'glow', glow: true },
  { name: 'Paper Trail', bg: '#f4efe6', ink: '#1b1b1b', palette: P.bauhaus, font: 'playfair', body: 'serif', pattern: 'lines', route: 'solid' },
  { name: 'Track Spikes', bg: '#b8400f', bg2: '#8a2c06', ink: '#fff7ec', palette: ['#ffffff', '#ffd23f', '#1b1b1b', '#ffe8cc'], font: 'anton', pattern: 'lines', route: 'chunky' },
  { name: 'Riso Zine', bg: '#fff3e3', ink: '#1e1e1e', palette: P.riso, font: 'archivo', pattern: 'halftone', route: 'solid' },
  { name: 'Midnight Metro', layout: 'map', bg: '#050505', ink: '#f2f2f2', palette: ['#3a86ff', '#8338ec', '#ff006e', '#fb5607', '#ffd60a'], font: 'grotesk', body: 'grotesk', pattern: 'plain', route: 'glow' },
  { name: 'Sunrise Tempo', bg: '#2b0f3a', bg2: '#c4513a', ink: '#ffffff', palette: P.sunset, font: 'bebas', pattern: 'sunburst', route: 'solid' },
  { name: 'Matcha Morning', bg: '#eef1e6', ink: '#1f2a1c', palette: P.matcha, font: 'fraunces', body: 'serif', pattern: 'topo', route: 'solid' },
  { name: 'Vaporwave', bg: '#1b0a3c', bg2: '#4a1a70', ink: '#ffffff', palette: P.vapor, font: 'righteous', pattern: 'grid', route: 'glow', glow: true },
  { name: 'Blueprint', bg: '#0d3b66', ink: '#e8f1ff', palette: ['#ffffff', '#9fd3ff', '#ffd166', '#cfe8ff'], font: 'spacemono', body: 'mono', pattern: 'grid', route: 'dashed' },
  { name: 'Chalkboard', bg: '#1f2b24', ink: '#f1f1e6', palette: ['#ffadad', '#ffd6a5', '#fdffb6', '#caffbf', '#9bf6ff', '#bdb2ff'], font: 'marker', pattern: 'dots', route: 'marker' },
  { name: 'Desert Ultra', layout: 'map', bg: '#f2d7b6', ink: '#3b2414', palette: ['#f59e0b', '#ea580c', '#c2410c', '#9a3412', '#78350f'], font: 'staatliches', pattern: 'topo', route: 'solid' },
  { name: 'Arctic', bg: '#e8f4fa', ink: '#0b2545', palette: P.ice, font: 'grotesk', body: 'grotesk', pattern: 'rings', route: 'solid' },
  { name: 'Lava Run', bg: '#120404', bg2: '#2e0a00', ink: '#fff4ec', palette: P.fire, font: 'anton', pattern: 'sunburst', route: 'glow', glow: true },
  { name: 'Bubblegum', bg: '#ffe5ef', ink: '#3d0a2b', palette: ['#ff4d8d', '#7b2cbf', '#ff9e00', '#00b4d8', '#ff006e'], font: 'fredoka', body: 'rounded', pattern: 'dots', route: 'chunky' },
  { name: 'Mono Classic', bg: '#ffffff', ink: '#111111', palette: ['#111111', '#e63946'], font: 'archivo', pattern: 'plain', route: 'solid' },
  { name: 'Noir', layout: 'map', bg: '#000000', ink: '#ffffff', palette: ['#5e5e5e', '#9a9a9a', '#d4d4d4', '#ffffff'], font: 'bebas', pattern: 'scanlines', route: 'solid' },
  { name: 'Golden Hour', bg: '#1a1206', bg2: '#3b2507', ink: '#fff6e0', palette: P.gold, font: 'playfair', body: 'serif', pattern: 'rings', route: 'glow', glow: true },
  { name: 'Tropic Thunder', bg: '#023047', ink: '#ffffff', palette: P.tropic, font: 'luckiest', pattern: 'waves', route: 'solid' },
  { name: 'Pixel Quest', bg: '#0f0f23', ink: '#ffffff', palette: P.pico, font: 'pixel', body: 'mono', pattern: 'grid', route: 'chunky' },
  { name: 'Brutalist', bg: '#e9e9e2', ink: '#000000', palette: ['#ff3b00', '#000000', '#0047ff'], font: 'rubikmono', body: 'grotesk', pattern: 'frame', route: 'outline' },
  { name: 'Forest Trail', layout: 'map', bg: '#0f1f17', ink: '#eaf4ec', palette: ['#52b788', '#95d5b2', '#d8f3dc', '#ffd166', '#f4a261'], font: 'fraunces', body: 'serif', pattern: 'topo', route: 'solid' },
  { name: 'Cyber Lime', bg: '#0a0a0a', ink: '#eaffd0', palette: ['#c6ff00', '#00ffa3', '#ffffff', '#7cff6b'], font: 'spacemono', body: 'mono', pattern: 'scanlines', route: 'glow' },
  { name: 'Peach Fuzz', bg: '#ffd7c2', ink: '#3d1f14', palette: ['#ff6b4a', '#7a3cff', '#00a5a8', '#ffb400', '#ff3d7f'], font: 'syne', pattern: 'diagonal', route: 'solid' },
  { name: 'Ocean Drive', layout: 'map', bg: '#0a2342', bg2: '#126872', ink: '#ffffff', palette: ['#0077b6', '#00b4d8', '#48cae4', '#90e0ef', '#caf0f8'], font: 'teko', pattern: 'waves', route: 'glow' },
  { name: 'Comic Pop', bg: '#ffe74c', ink: '#111111', palette: ['#ff5964', '#35a7ff', '#111111', '#6bf178', '#ffffff'], font: 'bangers', pattern: 'halftone', route: 'outline' },
  { name: 'Lavender Haze', bg: '#2a1e3f', ink: '#f5edff', palette: P.lavender, font: 'instrument', body: 'serif', pattern: 'stars', route: 'glow', glow: true },
  { name: 'Swiss', layout: 'map', bg: '#f2f2f2', ink: '#111111', palette: ['#111111', '#e30613'], font: 'grotesk', body: 'grotesk', pattern: 'grid', route: 'solid' },
  { name: 'Aurora', bg: '#021014', bg2: '#06303a', ink: '#ffffff', palette: P.aurora, font: 'unbounded', pattern: 'stars', route: 'glow', glow: true },
  { name: 'Retro Rally', bg: '#f1e3c8', ink: '#2b2118', palette: ['#e4572e', '#f3a712', '#29335c', '#669bbc', '#a8c686'], font: 'bungee', pattern: 'sunburst', route: 'chunky' },
  { name: 'Ember', layout: 'map', bg: '#1c1917', ink: '#fafaf9', palette: ['#fed7aa', '#fdba74', '#fb923c', '#f97316', '#ea580c'], font: 'oswald', pattern: 'dots', route: 'solid' },
  { name: 'Sakura', bg: '#fff5f7', ink: '#4a1c2c', palette: P.sakura, font: 'dmserif', body: 'serif', pattern: 'confetti', route: 'solid' },
  { name: 'Deep Space', bg: '#000010', ink: '#ffffff', palette: P.spectrum, font: 'rajdhani', pattern: 'stars', route: 'glow' },
  { name: 'Ink & Gold', bg: '#0e0e0e', ink: '#f6e7c1', palette: P.gold, font: 'playfair', body: 'serif', pattern: 'frame', route: 'double' },
  { name: 'Citrus Splash', bg: '#fffbe6', ink: '#1d1d1b', palette: ['#ff8800', '#9ccc00', '#ff4400', '#ffb000', '#00a6a6'], font: 'oswald', pattern: 'confetti', route: 'chunky' },
  ...WIRE,
]);

const BIKE = make('bike', [
  { name: 'Peloton', bg: '#0b0f17', ink: '#ffffff', accent: '#fbbf24', palette: P.spectrum, font: 'barlow', pattern: 'dots', route: 'solid' },
  { name: 'Street Map', layout: 'map', bg: '#0b0f17', ink: '#ffffff', accent: '#fbbf24', palette: P.speed, font: 'barlow', pattern: 'plain', route: 'solid' },
  { name: 'Maillot Jaune', bg: '#ffd400', ink: '#111111', palette: ['#111111', '#e10600', '#ffffff'], font: 'anton', pattern: 'diagonal', route: 'outline' },
  { name: 'Velodrome', bg: '#2b1d14', bg2: '#4a3020', ink: '#ffffff', palette: ['#3b82f6', '#ef4444', '#ffffff', '#22c55e', '#facc15'], font: 'bebas', pattern: 'lines', route: 'solid' },
  { name: 'Rainbow Bands', bg: '#ffffff', ink: '#111111', palette: ['#3b82f6', '#ef4444', '#111111', '#facc15', '#22c55e'], font: 'archivo', pattern: 'frame', route: 'solid' },
  { name: 'Gravel Grind', layout: 'map', bg: '#d9c7a7', ink: '#2f2418', palette: ['#f59e0b', '#d97706', '#b45309', '#78350f', '#3f1d0b'], font: 'staatliches', pattern: 'topo', route: 'dashed' },
  { name: 'Alpine Pass', layout: 'map', bg: '#0b1e2d', bg2: '#1f4e5f', ink: '#ffffff', palette: ['#81a4cd', '#cae9ff', '#ffffff', '#ffd166', '#ef476f'], font: 'oswald', pattern: 'topo', route: 'solid' },
  { name: 'Cobbled Classics', bg: '#3a3a3a', ink: '#f0e6d2', palette: ['#e9c46a', '#f4a261', '#e76f51', '#ffffff'], font: 'playfair', body: 'serif', pattern: 'grid', route: 'outline' },
  { name: 'Criterium Night', bg: '#05070d', ink: '#ffffff', palette: P.neon, font: 'chakra', pattern: 'scanlines', route: 'glow', glow: true },
  { name: 'Celeste', bg: '#b8e3dc', ink: '#0f2b2a', palette: ['#0f2b2a', '#ff4f5e', '#ffffff', '#2a6f6a'], font: 'grotesk', body: 'grotesk', pattern: 'plain', route: 'chunky' },
  { name: 'Time Trial', bg: '#0d0d0d', ink: '#ffffff', palette: ['#ff3d00', '#ffffff'], font: 'orbitron', pattern: 'lines', route: 'solid' },
  { name: 'Canyon', layout: 'map', bg: '#3d1c12', ink: '#ffe8d6', palette: ['#ffd166', '#ffb347', '#ff7f51', '#ff5e78'], font: 'fraunces', body: 'serif', pattern: 'sunburst', route: 'solid' },
  { name: 'Coffee Ride', bg: '#f3e9dc', ink: '#3b2a20', palette: ['#6f4e37', '#c08552', '#3b2a20', '#d4a373', '#895737'], font: 'dmserif', body: 'serif', pattern: 'dots', route: 'solid' },
  { name: 'Fixie Neon', bg: '#1a0033', bg2: '#3a0a5c', ink: '#ffffff', palette: P.vapor, font: 'righteous', pattern: 'grid', route: 'glow', glow: true },
  { name: 'Frame Geometry', bg: '#0e4d92', ink: '#eaf2ff', palette: ['#ffffff', '#a8d1ff', '#ffe066'], font: 'spacemono', body: 'mono', pattern: 'grid', route: 'dashed' },
  { name: 'Mountain Stage', layout: 'map', bg: '#14281d', ink: '#f1f7ee', palette: ['#52b788', '#95d5b2', '#d8f3dc', '#ffd166', '#f4a261'], font: 'oswald', pattern: 'topo', route: 'solid' },
  { name: 'Polka Dot', bg: '#ffffff', ink: '#111111', palette: ['#e10600', '#111111'], font: 'bungee', pattern: 'polka', route: 'outline' },
  { name: 'Green Jersey', bg: '#00a650', ink: '#ffffff', palette: ['#ffffff', '#111111', '#ffe600'], font: 'anton', pattern: 'diagonal', route: 'outline' },
  { name: 'Midnight Express', layout: 'map', bg: '#000000', ink: '#ffffff', palette: ['#3a86ff', '#8338ec', '#ff006e', '#fb5607', '#ffd60a'], font: 'grotesk', body: 'grotesk', pattern: 'plain', route: 'glow' },
  { name: 'Retro Racer', bg: '#f1e3c8', ink: '#1d3557', palette: P.bauhaus, font: 'rubikmono', body: 'grotesk', pattern: 'sunburst', route: 'chunky' },
  { name: 'Tour Sunset', bg: '#2e1437', bg2: '#d4604a', ink: '#ffffff', palette: P.sunset, font: 'bebas', pattern: 'sunburst', route: 'solid' },
  { name: 'Carbon', layout: 'map', bg: '#151515', ink: '#e6e6e6', palette: ['#8e8e93', '#ffffff', '#ffcc00', '#ff3b30'], font: 'jetbrains', body: 'mono', pattern: 'scanlines', route: 'solid' },
  { name: 'Pastel Cruiser', bg: '#fdf6ec', ink: '#3a3a3a', palette: P.pastel, font: 'fredoka', body: 'rounded', pattern: 'confetti', route: 'chunky' },
  { name: 'Thunder Road', bg: '#1b1f3b', ink: '#ffffff', palette: ['#ffd23f', '#ee4266', '#3bceac', '#a06cd5'], font: 'teko', pattern: 'rings', route: 'glow' },
  { name: 'Comic Climb', bg: '#35a7ff', ink: '#111111', palette: ['#ffe74c', '#ff5964', '#ffffff', '#111111'], font: 'bangers', pattern: 'halftone', route: 'outline' },
  { name: 'Mint Spin', bg: '#e3fcef', ink: '#08372b', palette: ['#00a878', '#fe5e41', '#0b6e4f', '#f3a712', '#7d5ba6'], font: 'syne', pattern: 'lines', route: 'solid' },
  { name: '8-Bit Velo', bg: '#0f0f23', ink: '#ffffff', palette: P.pico, font: 'pixel', body: 'mono', pattern: 'grid', route: 'chunky' },
  { name: 'Lighthouse', layout: 'map', bg: '#f8f9fa', ink: '#212529', palette: ['#ffba08', '#e85d04', '#d00000', '#6a040f'], font: 'oswald', pattern: 'rings', route: 'solid' },
  { name: 'Nordic', layout: 'map', bg: '#2e3440', ink: '#eceff4', palette: P.nord, font: 'grotesk', body: 'grotesk', pattern: 'plain', route: 'solid' },
  { name: 'Solarized', bg: '#002b36', ink: '#fdf6e3', palette: P.solar, font: 'spacemono', body: 'mono', pattern: 'dots', route: 'solid' },
  { name: 'Gold Medal', bg: '#0e0e0e', ink: '#f6e7c1', palette: P.gold, font: 'playfair', body: 'serif', pattern: 'frame', route: 'double' },
  { name: 'Lagoon Loop', bg: '#013a40', ink: '#ffffff', palette: P.ocean, font: 'rajdhani', pattern: 'waves', route: 'glow' },
  { name: 'Cherry Blossom', bg: '#fff0f3', ink: '#4a1c2c', palette: P.sakura, font: 'dmserif', body: 'serif', pattern: 'confetti', route: 'solid' },
  { name: 'Tangerine', bg: '#ff7b00', ink: '#1a0a00', palette: ['#1a0a00', '#ffffff', '#ffd000', '#7a1f00'], font: 'archivo', pattern: 'diagonal', route: 'outline' },
  { name: 'Borealis', bg: '#021014', bg2: '#06303a', ink: '#ffffff', palette: P.aurora, font: 'unbounded', pattern: 'stars', route: 'glow', glow: true },
  { name: 'Infrared', layout: 'map', bg: '#0b0000', ink: '#fff0ea', palette: ['#ffd000', '#ffa600', '#ff6a00', '#ff2a00', '#ff3d6e'], font: 'anton', pattern: 'scanlines', route: 'glow' },
  ...WIRE,
]);

const SWIM = make('swim', [
  { name: 'Open Water', bg: '#031926', ink: '#ffffff', accent: '#38bdf8', palette: P.ocean, font: 'barlow', pattern: 'waves', route: 'solid' },
  { name: 'Coastline', layout: 'map', bg: '#071a2c', ink: '#ffffff', accent: '#38bdf8', palette: ['#0077b6', '#00b4d8', '#48cae4', '#90e0ef', '#caf0f8'], font: 'barlow', pattern: 'plain', route: 'solid' },
  { name: 'Lane Line', bg: '#e6f6ff', ink: '#023e8a', palette: ['#0077b6', '#d00000', '#ffb703', '#00b4d8'], font: 'anton', pattern: 'lines', route: 'chunky' },
  { name: 'Chlorine', bg: '#b8f2e6', ink: '#08415c', palette: ['#08415c', '#cc2936', '#00a6a6', '#efca08'], font: 'grotesk', body: 'grotesk', pattern: 'waves', route: 'solid' },
  { name: 'Deep End', bg: '#00111f', bg2: '#003049', ink: '#ffffff', palette: ['#4cc9f0', '#caf0f8', '#4895ef', '#90e0ef'], font: 'oswald', pattern: 'stars', route: 'glow', glow: true },
  { name: 'Riviera', layout: 'map', bg: '#fdf0d5', ink: '#003049', palette: ['#669bbc', '#003049', '#f4a261', '#c1121f'], font: 'playfair', body: 'serif', pattern: 'diagonal', route: 'solid' },
  { name: 'Lido', bg: '#ffffff', ink: '#0b3954', palette: ['#0b3954', '#ff5a5f', '#087e8b', '#ffc857'], font: 'bebas', pattern: 'diagonal', route: 'outline' },
  { name: 'Bioluminescence', bg: '#000814', ink: '#ffffff', palette: P.biolume, font: 'rajdhani', pattern: 'stars', route: 'glow', glow: true },
  { name: 'Coral Reef', bg: '#023047', ink: '#ffffff', palette: P.tropic, font: 'fredoka', body: 'rounded', pattern: 'waves', route: 'solid' },
  { name: 'Tidal', layout: 'map', bg: '#0a2342', ink: '#ffffff', palette: ['#2ca58d', '#84bc9c', '#fffd82', '#ff9b71'], font: 'teko', pattern: 'topo', route: 'solid' },
  { name: 'Sandbar', bg: '#f6e7cb', ink: '#2b2d42', palette: ['#118ab2', '#06d6a0', '#ef476f', '#ffb703'], font: 'syne', pattern: 'dots', route: 'solid' },
  { name: 'Ice Swim', bg: '#f0f8ff', ink: '#0b2545', palette: P.ice, font: 'grotesk', body: 'grotesk', pattern: 'rings', route: 'solid' },
  { name: 'Sunset Swim', bg: '#2b0f3a', bg2: '#c4513a', ink: '#ffffff', palette: P.sunset, font: 'bebas', pattern: 'sunburst', route: 'solid' },
  { name: 'Mermaid', bg: '#1b0f3a', ink: '#ffffff', palette: ['#7af8ff', '#c084fc', '#f472b6', '#5eead4', '#a78bfa'], font: 'righteous', pattern: 'waves', route: 'glow', glow: true },
  { name: 'Buoy', bg: '#ff6b00', ink: '#1a0d00', palette: ['#1a0d00', '#ffffff', '#ffd60a'], font: 'archivo', pattern: 'plain', route: 'outline' },
  { name: 'Fjord', layout: 'map', bg: '#1d2d35', ink: '#e8f1f2', palette: ['#457b9d', '#a8dadc', '#f1faee', '#e63946'], font: 'fraunces', body: 'serif', pattern: 'topo', route: 'solid' },
  { name: 'Pool Party', bg: '#00c2d1', ink: '#00121a', palette: ['#ffe74c', '#ff5964', '#ffffff', '#6a4c93'], font: 'luckiest', pattern: 'halftone', route: 'outline' },
  { name: 'Nautical', bg: '#f8f4e3', ink: '#14213d', palette: ['#14213d', '#fca311', '#c1121f'], font: 'dmserif', body: 'serif', pattern: 'rings', route: 'double' },
  { name: 'Kelp Forest', bg: '#0c1f14', ink: '#eaf4ec', palette: P.forest, font: 'oswald', pattern: 'waves', route: 'solid' },
  { name: 'Pixel Splash', bg: '#0f0f23', ink: '#ffffff', palette: P.pico, font: 'pixel', body: 'mono', pattern: 'grid', route: 'chunky' },
  { name: 'Deep Blue', layout: 'map', bg: '#001f54', ink: '#ffffff', palette: ['#6096ba', '#a3cef1', '#ffffff'], font: 'anton', pattern: 'scanlines', route: 'solid' },
  { name: 'Lagoon', bg: '#e0fbfc', ink: '#0d3b66', palette: ['#3d5a80', '#ee6c4d', '#98c1d9', '#293241'], font: 'fredoka', body: 'rounded', pattern: 'waves', route: 'solid' },
  { name: 'Night Swim', bg: '#000000', ink: '#ffffff', palette: P.neon, font: 'spacemono', body: 'mono', pattern: 'scanlines', route: 'glow' },
  { name: 'Seafoam', bg: '#d8f3dc', ink: '#1b4332', palette: ['#2d6a4f', '#e76f51', '#40916c', '#f4a261'], font: 'instrument', body: 'serif', pattern: 'dots', route: 'solid' },
  { name: 'Storm', layout: 'map', bg: '#22223b', ink: '#f2e9e4', palette: ['#4a4e69', '#9a8c98', '#c9ada7', '#f2e9e4'], font: 'bebas', pattern: 'diagonal', route: 'solid' },
  { name: 'Sunscreen', bg: '#fff3b0', ink: '#335c67', palette: ['#e09f3e', '#9e2a2b', '#335c67', '#540b0e'], font: 'bungee', pattern: 'sunburst', route: 'chunky' },
  { name: 'Aqua Neon', bg: '#1b0a3c', bg2: '#0a3a5c', ink: '#ffffff', palette: P.vapor, font: 'chakra', pattern: 'grid', route: 'glow', glow: true },
  { name: 'Paper Boat', bg: '#ffffff', ink: '#1d3557', palette: ['#1d3557', '#e63946', '#457b9d'], font: 'playfair', body: 'serif', pattern: 'lines', route: 'outline' },
  { name: 'Abyss', layout: 'map', bg: '#01040a', ink: '#cfe8ff', palette: ['#4361ee', '#4cc9f0', '#7209b7', '#f72585'], font: 'unbounded', pattern: 'stars', route: 'glow' },
  { name: 'Tropic Tide', bg: '#073b4c', ink: '#ffffff', palette: P.tropic, font: 'righteous', pattern: 'waves', route: 'solid' },
  { name: 'Marina', layout: 'map', bg: '#0b132b', ink: '#ffffff', palette: ['#5bc0be', '#ffffff', '#f4d35e', '#ee964b'], font: 'rajdhani', pattern: 'rings', route: 'solid' },
  { name: 'Salt', bg: '#f1f1f1', ink: '#222222', palette: ['#222222', '#00a8e8'], font: 'grotesk', body: 'grotesk', pattern: 'plain', route: 'solid' },
  { name: 'Gold Coast', bg: '#0e0e0e', ink: '#f6e7c1', palette: P.gold, font: 'playfair', body: 'serif', pattern: 'frame', route: 'double' },
  { name: 'Coral Pop', bg: '#ff8a7a', ink: '#2b0a05', palette: ['#2b0a05', '#ffffff', '#ffe066', '#00a6a6'], font: 'archivo', pattern: 'halftone', route: 'outline' },
  { name: 'Glacier', layout: 'map', bg: '#e8f1f5', ink: '#0b2545', palette: ['#81a4cd', '#3e7cb1', '#13315c', '#0b2545'], font: 'oswald', pattern: 'plain', route: 'solid' },
  { name: 'Wave Riders', bg: '#006494', ink: '#ffffff', palette: ['#ffffff', '#13293d', '#ffd166', '#e8f1f2'], font: 'teko', pattern: 'waves', route: 'chunky' },
  ...WIRE,
]);

const room = (r: Partial<RoomDecor> & Pick<RoomDecor, 'wall' | 'floor' | 'window' | 'wallArt'>): RoomDecor => ({
  wainscot: r.wall,
  plants: 1,
  fan: true,
  lamp: false,
  lights: false,
  disco: false,
  rug: null,
  bike: '#ef4444',
  kit: '#3b82f6',
  helmet: '#facc15',
  skin: '#f1c7a5',
  ...r,
});

const INDOOR = make('indoor', [
  { name: 'Cozy Loft', bg: '#2a1f1a', ink: '#fff6ec', accent: '#fbbf24', palette: P.ember, font: 'fredoka', body: 'rounded', pattern: 'plain', route: 'solid', room: room({ wall: '#f2c6a0', wainscot: '#e0a97f', floor: '#9a6a46', window: 'day', wallArt: 'peak', rug: '#c2553f', plants: 3, lamp: true }) },
  { name: 'Pain Cave', bg: '#0b0b10', ink: '#ffffff', accent: '#ff2bd6', palette: P.neon, font: 'chakra', pattern: 'plain', route: 'solid', room: room({ wall: '#24222e', floor: '#3a3744', window: 'night', wallArt: 'neon', neon: 'PAIN CAVE', plants: 0, bike: '#111827', kit: '#ff2bd6', helmet: '#00f0ff', lights: true }) },
  { name: 'Sunday Morning', bg: '#fff8ec', ink: '#3a2a1a', accent: '#f59e0b', palette: ['#f59e0b', '#ef4444', '#0ea5e9', '#84cc16', '#f97316'], font: 'fraunces', body: 'serif', pattern: 'plain', route: 'solid', room: room({ wall: '#fde9c9', wainscot: '#f7d7a8', floor: '#d9a066', window: 'day', wallArt: 'sun', plants: 3, rug: '#5fa8d3', bike: '#0ea5e9', kit: '#f97316' }) },
  { name: 'Rainy Day', bg: '#1d2733', ink: '#e8f1ff', accent: '#7dd3fc', palette: P.ocean, font: 'grotesk', body: 'grotesk', pattern: 'plain', route: 'solid', room: room({ wall: '#5b6b7f', wainscot: '#4b596b', floor: '#6b5544', window: 'rain', wallArt: 'peak', lamp: true, rug: '#d97706', bike: '#facc15', kit: '#22c55e' }) },
  { name: 'Snow Day', bg: '#eef4fb', ink: '#1e2a3a', accent: '#ef4444', palette: P.ice, font: 'oswald', pattern: 'plain', route: 'solid', room: room({ wall: '#c94f4f', wainscot: '#a63d3d', floor: '#8b5e3c', window: 'snow', wallArt: 'stripes', lights: true, rug: '#f8fafc', bike: '#1e293b', kit: '#ffffff', helmet: '#ef4444' }) },
  { name: 'Night Owl', bg: '#0c1024', ink: '#f3f4ff', accent: '#a78bfa', palette: P.lavender, font: 'righteous', pattern: 'plain', route: 'solid', room: room({ wall: '#2b2f5a', wainscot: '#232650', floor: '#3a2f4a', window: 'night', wallArt: 'peak', lamp: true, plants: 1, rug: '#7c3aed', bike: '#f472b6', kit: '#a78bfa' }) },
  { name: 'City Lights', bg: '#05060d', ink: '#ffffff', accent: '#fbbf24', palette: P.spectrum, font: 'bebas', pattern: 'plain', route: 'solid', room: room({ wall: '#1f2433', floor: '#2d3346', window: 'city', wallArt: 'stripes', plants: 1, fan: true, bike: '#fbbf24', kit: '#ef4444' }) },
  { name: 'Sunset Studio', bg: '#2e1437', ink: '#fff1e6', accent: '#ff7e5f', palette: P.sunset, font: 'syne', pattern: 'plain', route: 'solid', room: room({ wall: '#ffb4a2', wainscot: '#e5989b', floor: '#6d4c5e', window: 'sunset', wallArt: 'sun', plants: 3, rug: '#ffcdb2', bike: '#6d28d9', kit: '#fde047' }) },
  { name: 'Disco Spin', bg: '#140021', ink: '#ffffff', accent: '#f472b6', palette: P.vapor, font: 'bungee', pattern: 'plain', route: 'solid', room: room({ wall: '#3b0a57', floor: '#1c0530', window: 'night', wallArt: 'neon', neon: 'SPIN!', plants: 0, disco: true, bike: '#facc15', kit: '#f472b6', helmet: '#22d3ee' }) },
  { name: 'Scandi', bg: '#f5f3ef', ink: '#2b2b2b', accent: '#3f7d58', palette: P.matcha, font: 'grotesk', body: 'grotesk', pattern: 'plain', route: 'solid', room: room({ wall: '#ece8e1', floor: '#d6c3a5', window: 'day', wallArt: 'peak', plants: 3, rug: '#c9d6c3', bike: '#2b2b2b', kit: '#3f7d58', helmet: '#f5f3ef' }) },
  { name: 'Garage Gains', bg: '#17191c', ink: '#f2f2f2', accent: '#f97316', palette: P.ember, font: 'anton', pattern: 'plain', route: 'solid', room: room({ wall: '#6b7280', wainscot: '#4b5563', floor: '#9ca3af', window: 'day', wallArt: 'pegboard', plants: 0, bike: '#f97316', kit: '#111827', helmet: '#f97316' }) },
  { name: 'Retro Arcade', bg: '#0f0f23', ink: '#ffffff', accent: '#29adff', palette: P.pico, font: 'pixel', body: 'mono', pattern: 'plain', route: 'solid', room: room({ wall: '#1d2b53', floor: '#7e2553', window: 'night', wallArt: 'neon', neon: 'RAD', plants: 0, lights: true, bike: '#00e436', kit: '#ff004d', helmet: '#ffec27' }) },
  { name: 'Greenhouse', bg: '#0f2a1d', ink: '#ecfdf3', accent: '#4ade80', palette: P.forest, font: 'fraunces', body: 'serif', pattern: 'plain', route: 'solid', room: room({ wall: '#cfe8d5', wainscot: '#a7d3b5', floor: '#8a6b4f', window: 'day', wallArt: 'sun', plants: 3, rug: '#e9c46a', bike: '#e76f51', kit: '#2a9d8f' }) },
  { name: 'Power Graph', scene: 'classic', bg: '#0b0f17', ink: '#ffffff', accent: '#fbbf24', palette: P.spectrum, font: 'barlow', pattern: 'plain', route: 'solid' },
]);

const pool = (p: Partial<PoolDecor> & Pick<PoolDecor, 'deck' | 'deckKind' | 'water'>): PoolDecor => ({
  edge: ['#ffffff', '#cfe8f3'],
  ropes: ['#2563eb', '#facc15'],
  cap: '#ef4444',
  night: false,
  props: [],
  ...p,
});

const POOL = make('pool', [
  { name: 'Lido Summer', bg: '#063b55', ink: '#ffffff', accent: '#38bdf8', palette: P.ocean, font: 'fredoka', body: 'rounded', pattern: 'plain', route: 'solid', pool: pool({ deck: '#f1e4cf', deckKind: 'tile', water: ['#4dd6f0', '#1aa3d9'], props: ['umbrella', 'lounger', 'duck', 'ladder'] }) },
  { name: 'Night Swim', bg: '#020617', ink: '#e0f2fe', accent: '#22d3ee', palette: P.biolume, font: 'chakra', pattern: 'plain', route: 'solid', pool: pool({ deck: '#1e293b', deckKind: 'concrete', edge: ['#334155', '#475569'], water: ['#0e7490', '#082f49'], ropes: ['#22d3ee', '#f472b6'], cap: '#facc15', night: true, props: ['lights', 'ladder'] }) },
  { name: 'Riviera Retro', bg: '#fdf0d5', ink: '#003049', accent: '#c1121f', palette: ['#c1121f', '#003049', '#669bbc', '#f4a261'], font: 'playfair', body: 'serif', pattern: 'plain', route: 'solid', pool: pool({ deck: '#f6d5a8', deckKind: 'tile', edge: ['#ffffff', '#f4a261'], water: ['#7fd3e6', '#3a9fc2'], ropes: ['#c1121f', '#ffffff'], cap: '#c1121f', props: ['umbrella', 'lounger', 'ring'] }) },
  { name: 'Olympic', bg: '#0a1f44', ink: '#ffffff', accent: '#facc15', palette: ['#0085c7', '#f4c300', '#000000', '#009f3d', '#df0024'], font: 'oswald', pattern: 'plain', route: 'solid', pool: pool({ deck: '#e5e7eb', deckKind: 'tile', water: ['#38a3f1', '#0b63c5'], cap: '#ffffff', props: ['ladder'] }) },
  { name: 'Rooftop Sunset', bg: '#2e1437', ink: '#fff1e6', accent: '#ff7e5f', palette: P.sunset, font: 'syne', pattern: 'plain', route: 'solid', pool: pool({ deck: '#8d6e63', deckKind: 'wood', edge: ['#ffe0c2', '#ffb4a2'], water: ['#7ad7e0', '#e48aa3'], ropes: ['#ff7e5f', '#ffe066'], cap: '#6d28d9', props: ['lounger', 'palm', 'lights'] }) },
  { name: 'Tropical Lagoon', bg: '#023047', ink: '#ffffff', accent: '#06d6a0', palette: P.tropic, font: 'luckiest', pattern: 'plain', route: 'solid', pool: pool({ deck: '#f3dfb0', deckKind: 'sand', edge: ['#fff4d6', '#e9c46a'], water: ['#5ef2d6', '#13a3b5'], ropes: ['#ef476f', '#ffd166'], cap: '#ef476f', props: ['palm', 'flamingo', 'umbrella'] }) },
  { name: 'Rubber Duck Club', bg: '#fff7cc', ink: '#3b2f00', accent: '#f59e0b', palette: ['#f59e0b', '#ef4444', '#3b82f6', '#10b981'], font: 'bangers', pattern: 'plain', route: 'solid', pool: pool({ deck: '#ffffff', deckKind: 'tile', edge: ['#fde047', '#ffffff'], water: ['#67d4f5', '#2aa8e0'], ropes: ['#f59e0b', '#ffffff'], cap: '#f59e0b', props: ['ducks', 'ladder'] }) },
  { name: 'Flamingo Float', bg: '#ffe5ef', ink: '#4a0d2b', accent: '#ff4d8d', palette: P.sakura, font: 'righteous', pattern: 'plain', route: 'solid', pool: pool({ deck: '#ffd6e0', deckKind: 'tile', edge: ['#ffffff', '#ffb3c6'], water: ['#8ee4f0', '#45b8d8'], ropes: ['#ff4d8d', '#ffffff'], cap: '#ff4d8d', props: ['flamingo', 'umbrella', 'lounger'] }) },
  { name: 'Ice Bath', bg: '#e8f1f8', ink: '#0b2545', accent: '#3e7cb1', palette: P.ice, font: 'grotesk', body: 'grotesk', pattern: 'plain', route: 'solid', pool: pool({ deck: '#f8fbff', deckKind: 'concrete', edge: ['#dbeafe', '#ffffff'], water: ['#bfe3f5', '#6fb3d9'], ropes: ['#ef4444', '#ffffff'], cap: '#ef4444', props: ['snow', 'ladder'] }) },
  { name: 'Art Deco', bg: '#0e0e0e', ink: '#f6e7c1', accent: '#d4af37', palette: P.gold, font: 'playfair', body: 'serif', pattern: 'plain', route: 'solid', pool: pool({ deck: '#1c1c1c', deckKind: 'tile', edge: ['#d4af37', '#0e0e0e'], water: ['#1f6f78', '#0b3c49'], ropes: ['#d4af37', '#f6e7c1'], cap: '#d4af37', night: true, props: ['lights', 'ladder'] }) },
  { name: 'Jungle Pool', bg: '#0f2a1d', ink: '#ecfdf3', accent: '#4ade80', palette: P.forest, font: 'fraunces', body: 'serif', pattern: 'plain', route: 'solid', pool: pool({ deck: '#c9b38a', deckKind: 'wood', edge: ['#e9dcc0', '#a3b18a'], water: ['#56c7b0', '#1b7f78'], ropes: ['#e76f51', '#e9c46a'], cap: '#e76f51', props: ['leaves', 'palm', 'duck'] }) },
  { name: 'Bubblegum', bg: '#ffd6e8', ink: '#4a0d2b', accent: '#ff4d8d', palette: ['#ff4d8d', '#7b2cbf', '#00b4d8', '#ff9e00'], font: 'fredoka', body: 'rounded', pattern: 'plain', route: 'solid', pool: pool({ deck: '#ffc2dc', deckKind: 'tile', edge: ['#ffffff', '#ff8fbd'], water: ['#9be7ff', '#5fc4f0'], ropes: ['#7b2cbf', '#ffffff'], cap: '#7b2cbf', props: ['ring', 'duck', 'umbrella'] }) },
  { name: 'Minimal', bg: '#f4f4f4', ink: '#111111', accent: '#0ea5e9', palette: ['#111111', '#0ea5e9'], font: 'archivo', pattern: 'plain', route: 'solid', pool: pool({ deck: '#ffffff', deckKind: 'concrete', edge: ['#e5e5e5', '#ffffff'], water: ['#7dd3fc', '#38bdf8'], ropes: ['#111111', '#ffffff'], cap: '#111111' }) },
  { name: 'Stadium', scene: 'classic', bg: '#0b0f17', ink: '#ffffff', accent: '#38bdf8', palette: P.ocean, font: 'barlow', pattern: 'plain', route: 'solid' },
]);

// Flat line-figure themes: one background, one ink, one accent. Shared by every lap view so
// a treadmill run and a pool swim can wear the same look.
const MINIMAL = ([
  { name: 'Paper', bg: '#f4f1ea', ink: '#1b1b1b', accent: '#e4572e', palette: ['#e4572e'], font: 'grotesk', body: 'grotesk', pattern: 'plain', route: 'solid', line: { weight: 9, ground: 'solid', water: '#1f7fd1' } },
  { name: 'Ink', bg: '#111111', ink: '#f2f2f2', accent: '#ffd23f', palette: ['#ffd23f'], font: 'barlow', pattern: 'plain', route: 'solid', line: { weight: 9, ground: 'solid', water: '#3aa8ff' } },
  { name: 'Signal', bg: '#ff4d2e', ink: '#1a0a05', accent: '#ffffff', palette: ['#ffffff'], font: 'archivo', pattern: 'plain', route: 'solid', line: { weight: 13, ground: 'solid', water: '#0a2e9e' } },
  { name: 'Cobalt', bg: '#1f3cff', ink: '#ffffff', accent: '#ffe14d', palette: ['#ffe14d'], font: 'grotesk', body: 'grotesk', pattern: 'plain', route: 'solid', line: { weight: 12, ground: 'solid', water: '#9fe0ff' } },
  { name: 'Mint', bg: '#d9f5e5', ink: '#0e3b2c', accent: '#ff6b5b', palette: ['#ff6b5b'], font: 'fredoka', body: 'rounded', pattern: 'plain', route: 'solid', line: { weight: 11, ground: 'solid', water: '#1f7fd1' } },
  { name: 'Sand', bg: '#efe2cc', ink: '#3a2c1e', accent: '#2f6f8f', palette: ['#2f6f8f'], font: 'instrument', body: 'serif', pattern: 'plain', route: 'solid', line: { weight: 7, ground: 'solid', water: '#2a74c9' } },
  { name: 'Night', bg: '#0b1020', ink: '#dfe6ff', accent: '#6ee7ff', palette: ['#6ee7ff'], font: 'jetbrains', body: 'mono', pattern: 'plain', route: 'solid', line: { weight: 7, ground: 'dots', water: '#4fb3ff' } },
  { name: 'Lilac', bg: '#e9e1ff', ink: '#2a1b4d', accent: '#ff5fa2', palette: ['#ff5fa2'], font: 'syne', pattern: 'plain', route: 'solid', line: { weight: 10, ground: 'solid', water: '#2f6fe4' } },
  { name: 'Volt', bg: '#0d0d0d', ink: '#e8e8e8', accent: '#c6ff00', palette: ['#c6ff00'], font: 'oswald', pattern: 'plain', route: 'solid', line: { weight: 10, ground: 'solid', water: '#3aa8ff' } },
  { name: 'Tomato', bg: '#fff3ec', ink: '#2b1a14', accent: '#ff3d2e', palette: ['#ff3d2e'], font: 'dmserif', body: 'serif', pattern: 'plain', route: 'solid', line: { weight: 8, ground: 'solid', water: '#1f7fd1' } },
  { name: 'Mono', bg: '#ffffff', ink: '#000000', accent: '#000000', palette: ['#000000'], font: 'archivo', pattern: 'plain', route: 'solid', line: { weight: 12, ground: 'solid', water: '#1f7fd1' } },
  { name: 'Blueprint', bg: '#0d3b66', ink: '#e8f1ff', accent: '#ffd166', palette: ['#ffd166'], font: 'spacemono', body: 'mono', pattern: 'plain', route: 'solid', line: { weight: 6, ground: 'dashed', water: '#6cc4ff' } },
  { name: 'Peach', bg: '#ffd7c2', ink: '#3d1f14', accent: '#6a4cff', palette: ['#6a4cff'], font: 'bebas', pattern: 'plain', route: 'solid', line: { weight: 10, ground: 'solid', water: '#2a6fdb' } },
  { name: 'Chalk', bg: '#23302a', ink: '#eef0e6', accent: '#9be3c1', palette: ['#9be3c1'], font: 'caveat', pattern: 'plain', route: 'solid', line: { weight: 8, ground: 'dashed', water: '#6cc0f0' } },
] satisfies Spec[]).map((s): Spec => ({ ...s, hr: s.ink, scene: 'minimal' }));

const TRACK = make('track', [
  ...MINIMAL,
  { name: 'Stadium', scene: 'classic', bg: '#0b0f17', ink: '#ffffff', accent: '#a78bfa', palette: P.spectrum, font: 'barlow', pattern: 'plain', route: 'solid' },
]);
const TREADMILL = make('treadmill', MINIMAL);

export const THEMES: Record<ThemeFamily, Theme[]> = {
  run: RUN,
  bike: BIKE,
  swim: SWIM,
  track: TRACK,
  treadmill: TREADMILL,
  indoor: [...make('indoor', MINIMAL), ...INDOOR],
  pool: [...make('pool', MINIMAL), ...POOL],
};

const BY_ID = new Map(Object.values(THEMES).flat().map((t) => [t.id, t]));

/** The theme with this id when it belongs to the family, else the family's first. */
export function themeFor(family: ThemeFamily, id: string | undefined): Theme {
  const t = id ? BY_ID.get(id) : undefined;
  return t && t.family === family ? t : THEMES[family][0];
}

// ---- descriptions, for the theme gallery ----

const PATTERN_LABEL: Record<Pattern, string> = {
  plain: 'plain', dots: 'dots', grid: 'grid', lines: 'ruled lines', diagonal: 'stripes', rings: 'rings', topo: 'contours',
  halftone: 'halftone', sunburst: 'sunburst', waves: 'waves', scanlines: 'scanlines', stars: 'stars', confetti: 'confetti',
  frame: 'framed', polka: 'polka dots',
};

const ROUTE_LABEL: Record<RouteStyle, string> = {
  solid: 'solid line', glow: 'glowing line', outline: 'outlined line', dashed: 'dashed line', double: 'double line',
  chunky: 'chunky line', marker: 'marker line',
};

const ROUTE_FAMILIES: ThemeFamily[] = ['run', 'bike', 'swim'];

/** A short line on what a theme looks like: its story style, then its type. */
export function describeTheme(t: Theme): { look: string; type: string } {
  let look: string;
  if (ROUTE_FAMILIES.includes(t.family)) {
    const base = { map: 'Street map', pieces: 'Route pieces', wire: 'Wireframe 3D', prism: 'Prism 3D', atlas: 'Prism Atlas 3D' }[t.layout];
    look = `${base} · ${t.pattern === 'plain' ? ROUTE_LABEL[t.route] : `${PATTERN_LABEL[t.pattern]}, ${ROUTE_LABEL[t.route]}`}`;
  } else if (t.scene === 'minimal') {
    look = `Line figures · ${{ solid: 'solid', dashed: 'dashed', dots: 'dotted' }[t.line?.ground ?? 'solid']} lane`;
  } else if (t.scene === 'cartoon') {
    look = t.family === 'pool' ? 'Cartoon pool from above' : 'Cartoon room on a trainer';
  } else {
    look = t.family === 'indoor' ? 'Power graph' : '3D venue';
  }
  const display = FONTS[t.font].family;
  const body = BODY_FONTS[t.body].family;
  return { look, type: display === body ? display : `${display} + ${body}` };
}
