// The sky behind everything, in screen space: gradient, sun or moon, stars, moving cloud, lightning glow.

import * as THREE from 'three/webgpu';
import { color, float, floor, Fn, fract, hash, length, mix, screenUV, sin, smoothstep, texture, vec2, vec3 } from 'three/tsl';
import type { Palette } from '../palette';
import { u } from './uniforms';

const ASPECT = 1080 / 1920;

export function skyNode(p: Palette, noise: THREE.Texture) {
  return Fn(() => {
    const uvs = screenUV;
    const at = vec2(uvs.x.mul(ASPECT), uvs.y);
    let col = mix(color(p.skyTop), color(p.skyLow), smoothstep(0.0, 0.42, uvs.y)).toVar();

    // Sun or moon, high on the right, clear of the title.
    const disc = vec2(0.86 * ASPECT, 0.105);
    const d = length(at.sub(disc));
    if (p.sunPower > 0) {
      const glow = float(0.018).div(d.add(0.05)).pow(2).mul(p.sunPower);
      col.addAssign(color(p.sun).mul(glow.mul(1.7)));
      // A veiled sky shows the glow without a hard disc.
      if (p.sunPower > 0.5) col.addAssign(color(p.sun).mul(smoothstep(0.034, 0.030, d).mul(p.sunPower * 1.5)));
      // Slow rays.
      const off = at.sub(disc);
      const angle = off.y.atan(off.x);
      const rays = sin(angle.mul(11).add(u.time.mul(0.35))).mul(sin(angle.mul(7).sub(u.time.mul(0.22))));
      col.addAssign(color(p.sun).mul(rays.max(0).mul(smoothstep(0.5, 0.03, d)).mul(0.14 * p.sunPower)));
    }
    if (p.moon > 0) {
      const body = smoothstep(0.033, 0.030, d);
      const bite = smoothstep(0.029, 0.033, length(at.sub(disc).sub(vec2(-0.014, -0.008))));
      col.addAssign(color('#f3f7ff').mul(body.mul(bite).mul(1.25 * p.moon)));
      col.addAssign(color('#8fa8e0').mul(float(0.012).div(d.add(0.06)).pow(2).mul(p.moon)));
    }
    if (p.stars > 0) {
      const cell = at.mul(90);
      const id = floor(cell);
      const seed = id.x.add(id.y.mul(157));
      const pos = vec2(hash(seed), hash(seed.add(17)));
      const dist = length(fract(cell).sub(pos));
      const twinkle = sin(u.time.mul(2.4).add(hash(seed.add(5)).mul(40))).mul(0.4).add(0.6);
      const star = smoothstep(0.11, 0.0, dist).mul(hash(seed.add(9)).greaterThan(0.86).select(1, 0));
      col.addAssign(color('#cfe0ff').mul(star.mul(twinkle).mul(smoothstep(0.55, 0.15, uvs.y)).mul(1.4 * p.stars)));
    }

    // Two layers of cloud drifting the way the wind crosses the screen.
    if (p.cloud > 0) {
      const drift = u.windScreen.mul(u.time.mul(u.windSpeed.mul(0.0011).add(0.008)));
      const q = vec2(at.x.mul(1.1), at.y.mul(2.6));
      const a = texture(noise, q.sub(drift)).r;
      const b = texture(noise, q.mul(2.3).sub(drift.mul(1.7))).g;
      const n = a.mul(0.7).add(b.mul(0.3));
      const edge = float(0.66 - p.cloud * 0.24);
      const cover = smoothstep(edge, edge.add(0.22), n).mul(smoothstep(0.62, 0.2, uvs.y));
      const lit = mix(color(p.cloudColor).mul(0.62), color(p.cloudColor).mul(1.05), smoothstep(edge, 0.85, b.add(a).mul(0.5)));
      col.assign(mix(col, lit, cover.mul(0.35 + p.cloud * 0.55)));
    }

    // Lightning lights the cloud from inside.
    const sheet = texture(noise, at.mul(1.7).add(vec2(0.31, 0.07))).r;
    col.addAssign(vec3(0.55, 0.5, 0.95).mul(u.flash.mul(sheet.mul(sheet).mul(1.8)).mul(smoothstep(0.7, 0.0, uvs.y))));
    return col;
  })();
}
