// The sky behind everything: gradient, sun or moon, stars and procedural clouds that drift with the wind.
import { useLayoutEffect, useMemo } from 'react';
import * as THREE from 'three';
import { HEIGHT, WIDTH, type Conditions, type View } from '../data';
import type { Palette } from '../palette';
import { color, NOISE } from './glsl';

const vertex = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }
`;

const fragment = /* glsl */ `
uniform vec3 uZenith, uHorizon, uSun, uCloud, uCloudShade;
uniform float uFocal, uPitch, uYaw, uTime, uCover, uStars, uSunAmount, uMoon, uFlash, uFogAmount;
uniform vec2 uCentre, uWind, uSunAt;
varying vec2 vUv;
${NOISE}
void main() {
  vec2 px = vec2(vUv.x * ${WIDTH}.0, (1.0 - vUv.y) * ${HEIGHT}.0);
  float u = (px.x - uCentre.x) / uFocal, w = (uCentre.y - px.y) / uFocal;
  vec3 d = normalize(vec3(u, w * cos(uPitch) - sin(uPitch), -w * sin(uPitch) - cos(uPitch)));
  float elev = asin(clamp(d.y, -1.0, 1.0));
  float az = atan(d.x, -d.z) + uYaw;
  float e = clamp(elev / 0.32, 0.0, 1.0);
  vec3 col = mix(uHorizon, uZenith, pow(e, 0.65));

  if (uStars > 0.0 && elev > 0.0) {
    vec2 g = vec2(az, elev) * 90.0;
    vec2 cell = floor(g);
    float h = hash21(cell);
    vec2 o = vec2(hash21(cell + 3.1), hash21(cell + 7.7)) * 0.7 + 0.15;
    float s = smoothstep(0.13, 0.02, length(fract(g) - o)) * step(0.86, h);
    float tw = 0.6 + 0.4 * sin(uTime * 3.0 + h * 40.0);
    col += vec3(0.85, 0.9, 1.0) * s * tw * 1.6 * uStars * smoothstep(0.01, 0.08, elev);
  }

  // Sun or moon.
  vec2 rel = px - uSunAt;
  float r = length(rel);
  if (uMoon < 0.5) {
    float disc = smoothstep(52.0, 49.0, r);
    float halo = exp(-r / 120.0) * 0.75 + exp(-r / 420.0) * 0.28;
    float a = atan(rel.y, rel.x);
    float rays = (0.5 + 0.5 * sin(a * 11.0 + uTime * 0.35)) * (0.5 + 0.5 * sin(a * 7.0 - uTime * 0.22));
    col += uSun * (halo + rays * exp(-r / 230.0) * 0.32 * smoothstep(50.0, 90.0, r)) * uSunAmount;
    col = mix(col, uSun * 2.6, disc * smoothstep(0.3, 0.9, uSunAmount));
  } else {
    float disc = smoothstep(46.0, 43.5, r) * smoothstep(40.0, 44.0, length(rel - vec2(24.0, -14.0)));
    float crater = 0.82 + 0.18 * fbm(rel / 13.0);
    col += uSun * (exp(-r / 90.0) * 0.22 + exp(-r / 340.0) * 0.08) * uSunAmount;
    col = mix(col, uSun * 1.35 * crater, disc * uSunAmount);
  }

  // Clouds on a plane overhead, moving the way the wind blows over the map.
  if (elev > -0.02 && uCover > 0.0) {
    float c = cos(uYaw), s = sin(uYaw);
    // Direction in world x east, y north.
    vec2 wd = vec2(d.x * c - d.z * s, -d.x * s - d.z * c);
    vec2 p = wd / (max(elev, 0.0) + 0.16) * 2.1 - uWind * uTime * 0.11;
    float n = fbm(p + fbm(p * 1.7) * 0.9);
    float th = mix(0.72, 0.24, uCover);
    float a = smoothstep(th, th + 0.24, n) * smoothstep(-0.01, 0.06, elev);
    float lit = smoothstep(th, th + 0.45, fbm(p * 1.3 + vec2(0.35, -0.2)));
    vec3 cc = mix(uCloud, uCloudShade, lit * (0.35 + 0.65 * uCover));
    cc += uSun * exp(-r / 260.0) * 0.5 * uSunAmount;
    cc += vec3(0.75, 0.7, 1.0) * uFlash * 1.5 * smoothstep(0.35, 0.85, fbm(p * 0.8 + 4.0));
    col = mix(col, cc, a * 0.94);
  }

  col = mix(col, uHorizon, uFogAmount * (1.0 - e * 0.65));
  col += vec3(0.42, 0.4, 0.65) * uFlash * 0.45;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

export function Sky({ view, endYaw, time, palette, cond, flash }: { view: View; endYaw: number; time: number; palette: Palette; cond: Conditions; flash: number }) {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: fragment,
        depthTest: false,
        depthWrite: false,
        uniforms: {
          uZenith: { value: new THREE.Color() },
          uHorizon: { value: new THREE.Color() },
          uSun: { value: new THREE.Color() },
          uCloud: { value: new THREE.Color() },
          uCloudShade: { value: new THREE.Color() },
          uFocal: { value: 1 },
          uPitch: { value: 0 },
          uYaw: { value: 0 },
          uTime: { value: 0 },
          uCover: { value: 0 },
          uStars: { value: 0 },
          uSunAmount: { value: 0 },
          uMoon: { value: 0 },
          uFlash: { value: 0 },
          uFogAmount: { value: 0 },
          uCentre: { value: new THREE.Vector2() },
          uWind: { value: new THREE.Vector2() },
          uSunAt: { value: new THREE.Vector2() },
        },
      }),
    [],
  );
  useLayoutEffect(() => {
    const u = material.uniforms;
    u.uZenith.value.copy(color(palette.zenith));
    u.uHorizon.value.copy(color(palette.horizon));
    u.uSun.value.copy(color(palette.sun));
    u.uCloud.value.copy(color(palette.cloud));
    u.uCloudShade.value.copy(color(palette.cloudShade));
    u.uFocal.value = view.focal;
    u.uPitch.value = view.pitch;
    u.uYaw.value = view.yaw;
    u.uTime.value = time;
    u.uCover.value = palette.cover;
    u.uStars.value = palette.stars;
    u.uSunAmount.value = palette.sunAmount;
    u.uMoon.value = cond.night ? 1 : 0;
    u.uFlash.value = flash;
    u.uFogAmount.value = palette.fog;
    u.uCentre.value.set(view.cx, view.cy);
    u.uWind.value.set(...(cond.windTo ?? [0.3, 0]));
    // The sky turns a little with the turntable; the sun stays in frame.
    u.uSunAt.value.set(905 + (view.yaw - endYaw) * 140, 290 - (view.yaw - endYaw) * 40);
  });
  return (
    <mesh frustumCulled={false} renderOrder={-10} material={material}>
      <planeGeometry args={[2, 2]} />
    </mesh>
  );
}
