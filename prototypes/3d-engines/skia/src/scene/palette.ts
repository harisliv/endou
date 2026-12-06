// Sky, light and weather amounts for each condition, by day and by night.
import type { Sky } from '../../../../../packages/core/src/weather';
import { mixHex } from './kit';

export type Palette = {
  skyTop: string;
  skyLow: string;
  ground: string;
  groundLit: string;
  line: string;
  water: string;
  green: string;
  sun: string;
  /** Amounts 0..1. */
  cloud: number;
  fog: number;
  wet: number;
  snow: number;
  shine: number;
  rain: number;
  flakes: number;
  night: number;
  thunder: boolean;
};

type Base = Omit<Palette, 'night' | 'sun'>;
const BASE: Record<Sky, Base> = {
  clear: { skyTop: '#1663c7', skyLow: '#7fc2f2', ground: '#123249', groundLit: '#2b6178', line: '#b5e2f4', water: '#4fd0ff', green: '#3fbf8a', cloud: 0.22, fog: 0, wet: 0, snow: 0, shine: 1, rain: 0, flakes: 0, thunder: false },
  partly: { skyTop: '#2f6ea8', skyLow: '#a4c6de', ground: '#163246', groundLit: '#2c5468', line: '#b4d8e8', water: '#55c4ee', green: '#45ae86', cloud: 0.55, fog: 0, wet: 0, snow: 0, shine: 0.7, rain: 0, flakes: 0, thunder: false },
  cloudy: { skyTop: '#46525f', skyLow: '#8f9ba8', ground: '#222f39', groundLit: '#34444f', line: '#b9c8d2', water: '#79b4d0', green: '#6f9c88', cloud: 0.95, fog: 0.05, wet: 0, snow: 0, shine: 0, rain: 0, flakes: 0, thunder: false },
  fog: { skyTop: '#6d7a83', skyLow: '#b4bdc1', ground: '#2c3a42', groundLit: '#4b5a62', line: '#d5dee2', water: '#9cc9da', green: '#8fb4a2', cloud: 0.4, fog: 1, wet: 0.1, snow: 0, shine: 0.25, rain: 0, flakes: 0, thunder: false },
  drizzle: { skyTop: '#384859', skyLow: '#708092', ground: '#17232f', groundLit: '#2b3c4b', line: '#a9c0d3', water: '#5fb2dd', green: '#4f9580', cloud: 0.85, fog: 0.18, wet: 0.6, snow: 0, shine: 0, rain: 0.4, flakes: 0, thunder: false },
  rain: { skyTop: '#222f40', skyLow: '#4f6074', ground: '#101b28', groundLit: '#233649', line: '#9dbbd4', water: '#4aa8e0', green: '#3f8a78', cloud: 1, fog: 0.22, wet: 1, snow: 0, shine: 0, rain: 1, flakes: 0, thunder: false },
  snow: { skyTop: '#5c708e', skyLow: '#bccadd', ground: '#2c3d58', groundLit: '#566c8c', line: '#e4eefb', water: '#8fd2ff', green: '#9cc6c2', cloud: 0.8, fog: 0.2, wet: 0, snow: 1, shine: 0.15, rain: 0, flakes: 1, thunder: false },
  thunder: { skyTop: '#141629', skyLow: '#3d3a61', ground: '#0e1121', groundLit: '#222747', line: '#a8afdd', water: '#6c9cf0', green: '#4b7c82', cloud: 1, fog: 0.15, wet: 1, snow: 0, shine: 0, rain: 1.2, flakes: 0, thunder: true },
};

export function paletteFor(sky: Sky, night: boolean): Palette {
  const b = BASE[sky];
  if (!night) return { ...b, night: 0, sun: '#ffe2a0' };
  const dim = (c: string, to: string, t: number) => mixHex(c, to, t);
  return {
    ...b,
    skyTop: dim(b.skyTop, '#03050f', 0.86),
    skyLow: dim(b.skyLow, '#0f1a36', 0.76),
    ground: dim(b.ground, '#050a16', 0.66),
    groundLit: dim(b.groundLit, '#14213f', 0.62),
    line: dim(b.line, '#6f86c4', 0.45),
    sun: '#e8eeff',
    night: 1,
  };
}
