// Sky, ground and air for each condition, by day and by night.

import type { Condition } from './data';

export type Palette = {
  skyTop: string;
  skyLow: string;
  ground: string;
  groundFar: string;
  street: string;
  green: string;
  water: string;
  haze: string;
  wind: string;
  sun: string;
  /** 0..1 strengths. */
  sunPower: number;
  cloud: number;
  cloudColor: string;
  fog: number;
  rain: number;
  snow: number;
  wet: number;
  stars: number;
  moon: number;
  bloom: number;
  lightning: number;
};

const base = { cloud: 0.15, fog: 0, rain: 0, snow: 0, wet: 0, stars: 0, moon: 0, bloom: 0.55, lightning: 0, sunPower: 0, cloudColor: '#ffffff' };

const DAY: Record<Condition, Palette> = {
  clear: { ...base, skyTop: '#0b4fae', skyLow: '#7fc4f5', ground: '#0e2440', groundFar: '#2f6597', street: '#9cc6f2', green: '#3fae84', water: '#38b6ff', haze: '#7fc4f5', wind: '#e8f6ff', sun: '#ffd58a', sunPower: 1, cloud: 0.22, bloom: 0.42 },
  cloudy: { ...base, skyTop: '#3d4d66', skyLow: '#93a6be', ground: '#172335', groundFar: '#495a73', street: '#a5b8d2', green: '#4b9a7c', water: '#5aa9dc', haze: '#93a6be', wind: '#eef4fb', sun: '#dfe8f5', sunPower: 0.15, cloud: 0.85, cloudColor: '#c9d4e2', bloom: 0.42 },
  fog: { ...base, skyTop: '#59626c', skyLow: '#a9b0b6', ground: '#1d252d', groundFar: '#79828a', street: '#aab6c0', green: '#5c8c78', water: '#6f9fbd', haze: '#b4bbc2', wind: '#f2f5f7', sun: '#f4efe4', sunPower: 0.3, cloud: 0.4, cloudColor: '#c6ccd2', fog: 1, bloom: 0.5 },
  rain: { ...base, skyTop: '#16202d', skyLow: '#4a5a6e', ground: '#0b121c', groundFar: '#2b3848', street: '#6d8aac', green: '#2f7766', water: '#3f8fc4', haze: '#4a5a6e', wind: '#a9c4e0', sun: '#8ea4c0', cloud: 1, cloudColor: '#6b7a8d', rain: 1, wet: 1, bloom: 0.6 },
  snow: { ...base, skyTop: '#55688a', skyLow: '#b9c6da', ground: '#26334a', groundFar: '#8a9ab5', street: '#c3d3ec', green: '#7fb3a4', water: '#86b9e8', haze: '#b9c6da', wind: '#ffffff', sun: '#eef3ff', sunPower: 0.2, cloud: 0.75, cloudColor: '#dfe6f1', snow: 1, bloom: 0.38 },
  thunder: { ...base, skyTop: '#0d0b1a', skyLow: '#3c3358', ground: '#0a0a14', groundFar: '#241f38', street: '#6f6a9a', green: '#3d6a6c', water: '#4a6fc0', haze: '#3c3358', wind: '#b9b4e6', sun: '#8a7fc0', cloud: 1, cloudColor: '#57507a', rain: 1, wet: 1, bloom: 0.65, lightning: 1 },
};

/** Night keeps each condition's weather and takes the light out of it. */
const NIGHT: Partial<Palette> = { skyTop: '#01030b', skyLow: '#132450', ground: '#050a16', groundFar: '#101d3d', street: '#4d6aa6', green: '#21685f', water: '#2b6bb8', haze: '#132450', bloom: 0.75 };

export function paletteFor(condition: Condition, night: boolean): Palette {
  const day = DAY[condition];
  if (!night) return day;
  const dim = condition === 'snow' || condition === 'fog';
  return {
    ...day,
    ...NIGHT,
    ...(dim ? { skyLow: '#2b354f', haze: '#2b354f', ground: '#0c1222', groundFar: '#252e47' } : {}),
    sun: '#dbe6ff',
    sunPower: 0,
    moon: day.cloud < 0.5 ? 1 : 0.35,
    stars: day.cloud < 0.5 ? 1 : 0,
    cloudColor: '#2a3657',
    wind: '#a8c4ff',
  };
}
