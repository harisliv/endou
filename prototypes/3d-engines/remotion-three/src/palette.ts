// The look of each sky, day and night. Hex sRGB; three converts to linear for the shaders.
import type { Sky } from '../../../../packages/core/src/weather';

export type Palette = {
  zenith: string;
  horizon: string;
  ground: string;
  road: string;
  water: string;
  green: string;
  sun: string;
  /** 0..1: how much of the sun (or moon) shows. */
  sunAmount: number;
  cloud: string;
  cloudShade: string;
  cover: number;
  stars: number;
  fog: number;
  rain: number;
  snow: number;
  lightning: number;
};

type Base = Omit<Palette, 'cover' | 'sunAmount' | 'stars' | 'fog' | 'rain' | 'snow' | 'lightning'>;

const day = (b: Partial<Base>): Base => ({
  zenith: '#0a4a8f',
  horizon: '#8fd0f0',
  ground: '#12324a',
  road: '#7fa9c4',
  water: '#2f9fd8',
  green: '#2f8a6a',
  sun: '#ffd58a',
  cloud: '#ffffff',
  cloudShade: '#a9c4da',
  ...b,
});

const night = (b: Partial<Base>): Base => ({
  zenith: '#02040c',
  horizon: '#1c2850',
  ground: '#070c19',
  road: '#40557d',
  water: '#1e5a96',
  green: '#164a45',
  sun: '#dfe8ff',
  cloud: '#56658c',
  cloudShade: '#1d2542',
  ...b,
});

export function paletteFor(sky: Sky, isNight: boolean): Palette {
  const fx = {
    cover: 0.08,
    sunAmount: 1,
    stars: isNight ? 1 : 0,
    fog: 0,
    rain: 0,
    snow: 0,
    lightning: 0,
  };
  const pick = isNight ? night : day;
  switch (sky) {
    case 'partly':
      return { ...pick({}), ...fx, cover: 0.4 };
    case 'cloudy':
      return {
        ...pick(isNight ? { zenith: '#0b0f1c', horizon: '#2b3148' } : { zenith: '#4c5e72', horizon: '#aebac6', ground: '#263542', road: '#8a9caa', water: '#4888ab', green: '#3d6c5c', cloud: '#e6ebef', cloudShade: '#64748a' }),
        ...fx,
        cover: 0.85,
        sunAmount: 0.15,
        stars: 0,
      };
    case 'fog':
      return {
        ...pick(isNight ? { zenith: '#161b28', horizon: '#3a4256', ground: '#141a27', cloud: '#4d566c' } : { zenith: '#75838e', horizon: '#c3cbd0', ground: '#34424c', road: '#93a3ad', water: '#5a93ad', green: '#4c7465', cloud: '#d5dcdf', cloudShade: '#97a4ac' }),
        ...fx,
        cover: 0.4,
        sunAmount: 0.3,
        stars: 0,
        fog: 1,
      };
    case 'drizzle':
    case 'rain':
      return {
        ...pick(isNight ? { zenith: '#05080f', horizon: '#1d2536', ground: '#060b13' } : { zenith: '#263545', horizon: '#73869a', ground: '#111f2c', road: '#64798c', water: '#2c76a3', green: '#24584d', cloud: '#9aa8b6', cloudShade: '#33414f' }),
        ...fx,
        cover: 0.9,
        sunAmount: 0,
        stars: 0,
        rain: sky === 'drizzle' ? 0.35 : 1,
        fog: 0.2,
      };
    case 'snow':
      return {
        ...pick(isNight ? { zenith: '#0c1120', horizon: '#39415c', ground: '#121a2c', road: '#56688e' } : { zenith: '#5c7089', horizon: '#c8d3e0', ground: '#2c3d52', road: '#a5bbd2', water: '#4b93bf', green: '#55807a', cloud: '#eef3f8', cloudShade: '#8b9cb2' }),
        ...fx,
        cover: 0.7,
        sunAmount: 0.15,
        stars: 0,
        snow: 1,
        fog: 0.18,
      };
    case 'thunder':
      return {
        ...pick(isNight ? { zenith: '#04040c', horizon: '#211f3a', ground: '#06070f' } : { zenith: '#141426', horizon: '#565270', ground: '#101424', road: '#585c80', water: '#2b5f96', green: '#234a49', cloud: '#716e8e', cloudShade: '#1d1c30' }),
        ...fx,
        cover: 0.95,
        sunAmount: 0,
        stars: 0,
        rain: 0.85,
        lightning: 1,
        fog: 0.15,
      };
    default:
      return { ...pick({}), ...fx };
  }
}

/** Lightning strikes: frame, where (share of the ground's size, east and north of the middle) and a seed. */
export const STRIKES = [
  { frame: 46, x: -0.55, y: 0.75, seed: 3 },
  { frame: 141, x: 0.6, y: 0.55, seed: 11 },
  { frame: 252, x: -0.15, y: 0.95, seed: 23 },
  { frame: 398, x: 0.45, y: 0.8, seed: 31 },
];

/** How lit the scene is by lightning at a frame, 0..1: two quick flickers then a fade. */
export function flashAt(frame: number): number {
  for (const s of STRIKES) {
    const t = frame - s.frame;
    if (t >= 0 && t < 14) return [1, 0.35, 0.1, 0.8, 0.55, 0.36, 0.24, 0.16, 0.1, 0.07, 0.05, 0.03, 0.02, 0.01][t];
  }
  return 0;
}
