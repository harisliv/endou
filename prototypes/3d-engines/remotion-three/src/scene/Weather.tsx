// The weather, in the scene with the route: wind streamlines blowing the true way over the map, rain slanted
// by it, snow drifting on it, fog banks, cloud puffs and lightning. Every particle's place is a function of
// its seed and the time, computed in the vertex shader.
import { useLayoutEffect, useMemo } from 'react';
import * as THREE from 'three';
import { HEIGHT, WIDTH, type Conditions, type Model, type View } from '../data';
import { STRIKES, type Palette } from '../palette';
import { color, NOISE, rng, v3 } from './glsl';
import { lineMaterial, segmentGeometry, type Segment } from './lines';

/** `count` quads (position.x 0..1 along, position.y -1..1 across), each with four random numbers and a segment index. */
function quads(count: number, segments: number, seed: number) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const rand = rng(seed);
  const seeds = new Float32Array(count * segments * 4);
  const seg = new Float32Array(count * segments);
  for (let i = 0; i < count; i++) {
    const four = [rand(), rand(), rand(), rand()];
    for (let k = 0; k < segments; k++) {
      seeds.set(four, (i * segments + k) * 4);
      seg[i * segments + k] = k;
    }
  }
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
  g.setAttribute('aSeg', new THREE.InstancedBufferAttribute(seg, 1));
  g.instanceCount = count * segments;
  return g;
}

/** World x east, y north, z up to three's axes. */
const W3 = 'vec3 w3(vec2 p, float z) { return vec3(p.x, z, -p.y); }';

/** Places a quad between two world points, `width` story pixels wide, scaled by distance. */
const STREAK = /* glsl */ `
uniform float uDist;
void streak(vec3 head, vec3 tail, float width) {
  vec4 ca = projectionMatrix * modelViewMatrix * vec4(head, 1.0);
  vec4 cb = projectionMatrix * modelViewMatrix * vec4(tail, 1.0);
  if (ca.w < uDist * 0.25 || cb.w < uDist * 0.25) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec2 res = vec2(${WIDTH}.0, ${HEIGHT}.0);
  vec2 a = ca.xy / ca.w * res * 0.5, b = cb.xy / cb.w * res * 0.5;
  vec2 dir = length(b - a) > 1e-3 ? normalize(b - a) : vec2(0.0, 1.0);
  float h = 0.5 * width * clamp(uDist / ca.w, 0.55, 2.4);
  vec2 p = mix(a, b, position.x) + vec2(-dir.y, dir.x) * position.y * h;
  vec4 c = position.x < 0.5 ? ca : cb;
  gl_Position = vec4(p / (res * 0.5) * c.w, c.z, c.w);
}
`;

const windVertex = /* glsl */ `
attribute vec4 aSeed;
attribute float aSeg;
uniform vec2 uWind;
uniform float uTime, uSpeed, uRadius, uSegments;
varying float vAlpha, vAcross;
${W3}
${STREAK}
// A fixed field of gently waving streamlines; particles run along them.
vec3 path(float along) {
  float lane = (aSeed.x - 0.5) * 2.0 * uRadius;
  float side = lane + sin(along * 0.0062 + lane * 0.011) * 46.0 + sin(along * 0.017 + aSeed.z * 6.28) * 15.0;
  float h = 24.0 + pow(aSeed.w, 1.6) * uRadius * 0.34 + sin(along * 0.009 + aSeed.x * 20.0) * 13.0;
  return w3(uWind * along + vec2(-uWind.y, uWind.x) * side, h);
}
void main() {
  float len = uRadius * 2.0;
  float s = fract(aSeed.y + uTime * uSpeed * (0.75 + aSeed.z * 0.5) / len);
  float head = s * len - uRadius;
  float step = uSpeed * (0.55 + aSeed.w * 0.25) / uSegments;
  float a = head - aSeg * step, b = a - step;
  float tail = 1.0 - (aSeg + position.x) / uSegments;
  vAlpha = tail * tail * smoothstep(0.0, 0.12, s) * smoothstep(1.0, 0.85, s);
  vAcross = position.y;
  streak(path(a), path(b), 1.2 + 4.4 * tail);
}
`;

const rainVertex = /* glsl */ `
attribute vec4 aSeed;
uniform vec2 uWind;
uniform float uTime, uRadius, uSlant;
varying float vAlpha, vAcross;
${W3}
${STREAK}
void main() {
  float top = uRadius * 0.8;
  float fall = fract(aSeed.y + uTime * (1.25 + aSeed.z * 0.5));
  vec2 p = (aSeed.xw - 0.5) * 2.0 * uRadius + uWind * (fall - 0.5) * top * uSlant;
  float z = top * (1.0 - fall);
  float len = 30.0 + aSeed.z * 34.0;
  vec3 head = w3(p, z);
  vec3 tail = w3(p - uWind * uSlant * len, z + len);
  vAlpha = (1.0 - position.x) * (0.35 + aSeed.z * 0.65) * smoothstep(0.0, 0.08, fall);
  vAcross = position.y;
  streak(head, tail, 2.4);
}
`;

const streakFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying float vAlpha, vAcross;
void main() {
  float a = vAlpha * uOpacity * smoothstep(1.0, 0.2, abs(vAcross));
  gl_FragColor = vec4(uColor, a);
  #include <colorspace_fragment>
}
`;

const snowVertex = /* glsl */ `
attribute vec4 aSeed;
uniform vec2 uWind;
uniform float uTime, uRadius, uDist, uDrift;
varying vec2 vQ;
varying float vAlpha;
${W3}
void main() {
  float top = uRadius * 0.75;
  float fall = fract(aSeed.y + uTime * (0.075 + aSeed.z * 0.07));
  vec2 base = (aSeed.xw - 0.5) * 2.0 * uRadius + uWind * uTime * uDrift;
  vec2 p = mod(base + uRadius, 2.0 * uRadius) - uRadius;
  p += vec2(sin(uTime * 1.7 + aSeed.x * 40.0), cos(uTime * 1.3 + aSeed.w * 40.0)) * 14.0;
  vec4 mv = modelViewMatrix * vec4(w3(p, top * (1.0 - fall)), 1.0);
  vec4 c = projectionMatrix * mv;
  float near = clamp(uDist / c.w, 0.5, 3.4);
  vec2 corner = vec2(position.x * 2.0 - 1.0, position.y);
  float size = (2.4 + aSeed.z * aSeed.z * 5.0) * near;
  c.xy += corner * size / vec2(${WIDTH / 2}.0, ${HEIGHT / 2}.0) * c.w;
  vQ = corner;
  vAlpha = smoothstep(0.0, 0.08, fall) * smoothstep(1.0, 0.92, fall) * (near > 2.0 ? 0.55 : 0.92) * step(uDist * 0.3, c.w);
  gl_Position = c;
}
`;
const snowFragment = /* glsl */ `
varying vec2 vQ;
varying float vAlpha;
void main() {
  float a = smoothstep(1.0, 0.15, length(vQ)) * vAlpha;
  gl_FragColor = vec4(vec3(0.93, 0.96, 1.0), a);
  #include <colorspace_fragment>
}
`;

/** Fog banks: flat sheets of drifting noise at a few heights. */
const fogVertex = /* glsl */ `
varying vec2 vWorld;
void main() {
  vWorld = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
const fogFragment = /* glsl */ `
uniform vec3 uColor;
uniform vec2 uWind;
uniform float uTime, uSpan, uOpacity, uLayer;
varying vec2 vWorld;
${NOISE}
void main() {
  vec2 p = vWorld / (uSpan * 0.27) - uWind * uTime * (0.2 + uLayer * 0.05) + uLayer * 7.3;
  float n = smoothstep(0.36, 0.74, fbm(p + fbm(p * 2.1 - uTime * 0.04) * 0.8));
  float edge = smoothstep(2.4, 1.0, length(vWorld) / uSpan);
  gl_FragColor = vec4(uColor, n * uOpacity * edge);
  #include <colorspace_fragment>
}
`;

/** Cloud puffs: soft billboards drifting over the far side of the map. */
const puffVertex = /* glsl */ `
attribute vec4 aSeed;
uniform vec2 uWind;
uniform float uTime, uSpan, uDist;
varying vec2 vQ;
varying float vSeed, vAlpha;
${W3}
void main() {
  float R = uSpan * 1.5;
  vec2 base = (aSeed.xy - 0.5) * 2.0 * R + uWind * uTime * uSpan * 0.028;
  vec2 p = mod(base + R, 2.0 * R) - R;
  vec4 mv = modelViewMatrix * vec4(w3(p, uSpan * (0.24 + aSeed.z * 0.16)), 1.0);
  // Only the far side has puffs, so they never hide the race.
  vAlpha = smoothstep(uDist * 1.02, uDist * 1.35, -mv.z) * smoothstep(R, R * 0.75, max(abs(p.x), abs(p.y)));
  vec2 corner = vec2(position.x * 2.0 - 1.0, position.y);
  mv.xy += corner * vec2(1.0, 0.42) * uSpan * (0.18 + aSeed.w * 0.2);
  vQ = corner;
  vSeed = aSeed.w * 31.0;
  gl_Position = projectionMatrix * mv;
}
`;
const puffFragment = /* glsl */ `
uniform vec3 uColor, uShade;
uniform float uTime, uOpacity, uFlash;
varying vec2 vQ;
varying float vSeed, vAlpha;
${NOISE}
void main() {
  float n = fbm(vQ * vec2(2.6, 1.8) + vSeed + uTime * 0.05);
  float a = smoothstep(1.0, 0.15, length(vQ) + (0.5 - n) * 1.5) * vAlpha * uOpacity;
  vec3 col = mix(uShade, uColor, smoothstep(-0.5, 0.7, vQ.y + (n - 0.5)));
  col += vec3(0.7, 0.65, 1.0) * uFlash * n;
  gl_FragColor = vec4(col, a);
  #include <colorspace_fragment>
}
`;

function shader(vertexShader: string, fragmentShader: string, values: Record<string, unknown>, additive = false, depthTest = false) {
  return new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest,
    side: THREE.DoubleSide,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, { value: v }])),
  });
}

function boltSegments(model: Model, strike: (typeof STRIKES)[number]): Segment[] {
  const rand = rng(strike.seed);
  const white = new THREE.Color('#d9d2ff');
  const out: Segment[] = [];
  const walk = (from: [number, number, number], steps: number, drop: number, spread: number, branch: boolean) => {
    let p = from;
    for (let k = 0; k < steps; k++) {
      const q: [number, number, number] = [p[0] + (rand() - 0.5) * spread, p[1] + (rand() - 0.5) * spread * 0.4, Math.max(0, p[2] - drop * (0.6 + rand() * 0.8))];
      out.push({ a: v3(...p), b: v3(...q), s0: 0, s1: 1, color: white });
      if (branch && rand() < 0.22) walk(q, 4, drop * 0.7, spread * 1.5, false);
      p = q;
    }
  };
  const span = model.span;
  walk([strike.x * span, strike.y * span, span * 0.5], 11, span * 0.05, span * 0.11, true);
  return out;
}

export function WeatherLayers({ model, view, frame, time, palette, cond, flash }: { model: Model; view: View; frame: number; time: number; palette: Palette; cond: Conditions; flash: number }) {
  const { span } = model;
  const parts = useMemo(() => {
    const zero = () => new THREE.Vector2();
    const SEGMENTS = 12;
    return {
      wind: quads(170, SEGMENTS, 7),
      windMaterial: shader(windVertex, streakFragment, { uWind: zero(), uTime: 0, uSpeed: 100, uRadius: span * 0.95, uSegments: SEGMENTS, uDist: 1, uColor: new THREE.Color('#e9fbff'), uOpacity: 0.7 }, true),
      rain: quads(3200, 1, 19),
      rainMaterial: shader(rainVertex, streakFragment, { uWind: zero(), uTime: 0, uRadius: span * 1.05, uSlant: 0.3, uDist: 1, uColor: new THREE.Color('#bcd9f5'), uOpacity: 0.6 }),
      snow: quads(2600, 1, 29),
      snowMaterial: shader(snowVertex, snowFragment, { uWind: zero(), uTime: 0, uRadius: span * 0.95, uDist: 1, uDrift: 40 }),
      fog: [0.015, 0.05, 0.1, 0.17].map((h, layer) => ({
        height: span * h,
        material: shader(fogVertex, fogFragment, { uColor: new THREE.Color(), uWind: zero(), uTime: 0, uSpan: span, uOpacity: 0, uLayer: layer }),
      })),
      puffs: quads(46, 1, 41),
      puffMaterial: shader(puffVertex, puffFragment, { uWind: zero(), uTime: 0, uSpan: span, uDist: 1, uColor: new THREE.Color(), uShade: new THREE.Color(), uOpacity: 0, uFlash: 0 }),
      bolts: STRIKES.map((strike) => ({
        strike,
        geometry: segmentGeometry(boltSegments(model, strike)),
        glow: lineMaterial({ width: 22, soft: 1, boost: 1.4, additive: true }),
        core: lineMaterial({ width: 4, boost: 4 }),
      })),
    };
  }, [model, span]);

  useLayoutEffect(() => {
    const wind = cond.windTo ?? [0, 0];
    const set = (m: THREE.ShaderMaterial, values: Record<string, number>) => {
      for (const [k, v] of Object.entries(values)) m.uniforms[k].value = v;
      m.uniforms.uWind?.value.set(...wind);
    };
    // Faster wind, faster streaks: world units a second.
    set(parts.windMaterial, { uTime: time + 20, uDist: view.dist, uSpeed: 70 + cond.windKmh * 9, uOpacity: palette.snow || palette.rain ? 0.42 : 0.72 });
    set(parts.rainMaterial, { uTime: time + 20, uDist: view.dist, uSlant: 0.12 + Math.min(0.6, cond.windKmh * 0.022), uOpacity: 0.62 * palette.rain });
    set(parts.snowMaterial, { uTime: time + 40, uDist: view.dist, uDrift: 18 + cond.windKmh * 3 });
    parts.fog.forEach(({ material }, i) => {
      set(material, { uTime: time, uOpacity: palette.fog * [0.5, 0.34, 0.16, 0.09][i] });
      material.uniforms.uColor.value.copy(color(palette.cloud));
    });
    set(parts.puffMaterial, { uTime: time + 9, uDist: view.dist, uOpacity: palette.cover > 0.3 ? 0.35 + palette.cover * 0.4 : 0.3, uFlash: flash });
    parts.puffMaterial.uniforms.uColor.value.copy(color(palette.cloud));
    parts.puffMaterial.uniforms.uShade.value.copy(color(palette.cloudShade));
    for (const b of parts.bolts) {
      const t = frame - b.strike.frame;
      const on = palette.lightning > 0 && t >= 0 && t < 9 && t !== 2;
      b.glow.uniforms.uHead.value = b.core.uniforms.uHead.value = on ? 1 : 0;
      b.glow.uniforms.uOpacity.value = 0.45 * (1 - t / 9);
      b.core.uniforms.uOpacity.value = 1 - t / 12;
    }
  });

  return (
    <group>
      {palette.fog > 0 &&
        parts.fog.map(({ height, material }, i) => (
          <mesh key={i} position-y={height} rotation-x={-Math.PI / 2} material={material} renderOrder={i < 2 ? 3 : 10 + i} frustumCulled={false}>
            <planeGeometry args={[span * 6, span * 6]} />
          </mesh>
        ))}
      <mesh geometry={parts.puffs} material={parts.puffMaterial} frustumCulled={false} renderOrder={14} />
      {parts.bolts.map((b, i) => (
        <group key={i}>
          <mesh geometry={b.geometry} material={b.glow} frustumCulled={false} renderOrder={15} />
          <mesh geometry={b.geometry} material={b.core} frustumCulled={false} renderOrder={16} />
        </group>
      ))}
      {cond.windTo && <mesh geometry={parts.wind} material={parts.windMaterial} frustumCulled={false} renderOrder={17} />}
      {palette.rain > 0 && <mesh geometry={parts.rain} material={parts.rainMaterial} frustumCulled={false} renderOrder={18} />}
      {palette.snow > 0 && <mesh geometry={parts.snow} material={parts.snowMaterial} frustumCulled={false} renderOrder={19} />}
    </group>
  );
}
