// The flat ground: a thin-line sketch of the map drawn once into a canvas texture (roads in red, water in green,
// parks in blue), coloured by the shader, which also lays cloud shadows, rain rings, snow and lightning on it.
// Flat on purpose: no terrain, contours, imagery or buildings.
import { useThree } from '@react-three/fiber';
import { useLayoutEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { Conditions, Model, View } from '../data';
import type { Palette } from '../palette';
import { color, NOISE } from './glsl';

const SIZE = 4096;

function sketchTexture(model: Model): THREE.CanvasTexture {
  const { sketch } = model.race.map;
  const [ox, oy] = model.wire.origin;
  const cover = model.cover;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, SIZE, SIZE);
  g.globalCompositeOperation = 'lighter';
  g.lineCap = g.lineJoin = 'round';
  const k = SIZE / (2 * cover);
  const path = (xy: number[]) => {
    for (let n = 0; n < xy.length; n += 2) {
      const x = (xy[n] - ox + cover) * k;
      const y = (cover - (oy - xy[n + 1])) * k;
      if (n) g.lineTo(x, y);
      else g.moveTo(x, y);
    }
  };
  const lines = (kind: string, style: string, width: number) => {
    g.strokeStyle = style;
    g.lineWidth = width;
    g.beginPath();
    for (const l of sketch.lines) if (l.kind === kind) path(l.xy);
    g.stroke();
  };
  g.fillStyle = 'rgb(0,0,110)';
  for (const a of sketch.areas) {
    g.beginPath();
    path(a.xy);
    g.fill();
  }
  lines('green', 'rgb(0,0,200)', 1.6);
  lines('street', 'rgb(110,0,0)', 1.4);
  lines('major', 'rgb(200,0,0)', 2.4);
  lines('building', 'rgb(90,0,0)', 1.2);
  lines('water', 'rgb(0,255,0)', 3.2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.NoColorSpace;
  return texture;
}

const vertex = /* glsl */ `
varying vec2 vWorld;
varying float vDepth;
void main() {
  // The plane lies in world x east, y north before it is laid flat.
  vWorld = position.xy;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;

const fragment = /* glsl */ `
uniform sampler2D uMap;
uniform vec3 uGround, uRoad, uWater, uGreen, uHorizon, uSun;
uniform float uCover, uSpan, uStep, uTime, uClouds, uRain, uSnow, uFlash, uReveal, uDist, uFog, uSunAmount;
uniform vec2 uWind;
varying vec2 vWorld;
varying float vDepth;
${NOISE}

// Rings spreading where drops land: one per cell, each on its own beat.
float ripples(vec2 p, float scale, float t) {
  vec2 g = p / scale;
  vec2 cell = floor(g);
  float h = hash21(cell);
  float age = fract(t * (1.1 + h * 0.6) + h * 7.0);
  vec2 o = vec2(hash21(cell + 5.0), hash21(cell + 9.0)) * 0.5 + 0.25;
  float d = length(fract(g) - o);
  float ring = smoothstep(0.035, 0.0, abs(d - age * 0.24));
  return ring * (1.0 - age) * (1.0 - age);
}

void main() {
  float r = length(vWorld) / uSpan;
  vec2 uv = vWorld / (2.0 * uCover) + 0.5;
  float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
  vec3 m = texture2D(uMap, uv).rgb * inside;

  vec3 col = uGround * (1.0 + 0.55 * exp(-r * r * 2.2));
  // A faint grid, the stand the route sits on.
  vec2 gq = vWorld / uStep;
  vec2 gw = fwidth(gq);
  vec2 gl = smoothstep(gw * 1.3, vec2(0.0), abs(fract(gq - 0.5) - 0.5));
  col += uRoad * max(gl.x, gl.y) * 0.09 * smoothstep(1.4, 0.3, r);

  // The map is sketched outward from the middle at the start, and fades away from the route.
  float reveal = smoothstep(uReveal + 0.1, uReveal - 0.25, r);
  float fade = mix(1.0, 0.3, smoothstep(0.55, 1.5, r)) * reveal;
  col = mix(col, uGreen, clamp(m.b, 0.0, 1.0) * 0.55 * fade);
  col = mix(col, uRoad, clamp(m.r, 0.0, 1.0) * 0.55 * fade);
  col = mix(col, uWater, clamp(m.g, 0.0, 1.0) * 0.95 * fade);

  // Cloud shadows travelling with the wind.
  vec2 cp = vWorld / (uSpan * 0.42) - uWind * uTime * 0.17;
  float shade = smoothstep(0.62 - uClouds * 0.22, 0.86 - uClouds * 0.16, fbm(cp));
  col *= 1.0 - shade * (0.18 + 0.2 * uClouds);
  // Warm light from the sun's side between the shadows.
  col += uSun * uSunAmount * (1.0 - shade) * 0.028 * smoothstep(-1.0, 1.4, (vWorld.x + vWorld.y) / uSpan);

  if (uRain > 0.0) {
    float rip = ripples(vWorld, 34.0, uTime) + ripples(vWorld + 517.0, 52.0, uTime + 0.37);
    col += uHorizon * rip * 1.15 * uRain * smoothstep(2.6, 0.4, r);
    // Wet patches catching the sky.
    float wet = smoothstep(0.52, 0.75, fbm(vWorld / 120.0));
    col = mix(col, uHorizon, wet * 0.16 * uRain);
  }
  if (uSnow > 0.0) {
    // Snow settles as the video goes.
    float n = fbm(vWorld / 75.0) * 0.75 + fbm(vWorld / 17.0) * 0.25;
    float lie = smoothstep(0.66, 0.4, n + 0.16 * (1.0 - smoothstep(0.0, 13.0, uTime)) - 0.02);
    col = mix(col, vec3(0.52, 0.61, 0.73), lie * 0.42 * uSnow * (1.0 - m.g));
    col += vec3(1.0) * step(0.985, hash21(floor(vWorld / 3.0))) * lie * 0.25;
  }

  col += vec3(0.35, 0.37, 0.6) * uFlash * (0.25 + 0.75 * clamp(m.r + m.g, 0.0, 1.0)) * 0.7;

  // Into the haze at the horizon, so the ground never ends in view.
  // Far ground thins out over the sky itself, so there is no seam whatever the sun does there.
  float haze = smoothstep(uDist * 1.15, uDist * 3.6, vDepth);
  haze = max(haze, uFog * smoothstep(uDist * 0.6, uDist * 1.6, vDepth) * 0.9);
  col = mix(col, uHorizon, haze * 0.6);
  gl_FragColor = vec4(col, 1.0 - smoothstep(0.35, 1.0, haze));
  #include <colorspace_fragment>
}
`;

export function Ground({ model, view, time, palette, cond, flash, reveal }: { model: Model; view: View; time: number; palette: Palette; cond: Conditions; flash: number; reveal: number }) {
  const anisotropy = useThree((s) => s.gl.capabilities.getMaxAnisotropy());
  const material = useMemo(() => {
    const map = sketchTexture(model);
    map.anisotropy = anisotropy;
    const c = () => ({ value: new THREE.Color() });
    const n = (value = 0) => ({ value });
    return new THREE.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      transparent: true,
      uniforms: {
        uMap: { value: map },
        uGround: c(),
        uRoad: c(),
        uWater: c(),
        uGreen: c(),
        uHorizon: c(),
        uSun: c(),
        uCover: n(model.cover),
        uSpan: n(model.span),
        uStep: n(model.wire.ground.step),
        uTime: n(),
        uClouds: n(),
        uRain: n(),
        uSnow: n(),
        uFlash: n(),
        uReveal: n(),
        uDist: n(),
        uFog: n(),
        uSunAmount: n(),
        uWind: { value: new THREE.Vector2() },
      },
    });
  }, [model, anisotropy]);
  useLayoutEffect(() => {
    const u = material.uniforms;
    u.uGround.value.copy(color(palette.ground));
    u.uRoad.value.copy(color(palette.road));
    u.uWater.value.copy(color(palette.water));
    u.uGreen.value.copy(color(palette.green));
    u.uHorizon.value.copy(color(palette.horizon));
    u.uSun.value.copy(color(palette.sun));
    u.uTime.value = time;
    u.uClouds.value = palette.cover;
    u.uRain.value = palette.rain;
    u.uSnow.value = palette.snow;
    u.uFlash.value = flash;
    u.uReveal.value = reveal;
    u.uDist.value = view.dist;
    u.uFog.value = palette.fog;
    u.uSunAmount.value = palette.sunAmount;
    u.uWind.value.set(...(cond.windTo ?? [0, 0]));
  });
  return (
    <mesh rotation-x={-Math.PI / 2} material={material} renderOrder={0}>
      <planeGeometry args={[model.span * 30, model.span * 30]} />
    </mesh>
  );
}
