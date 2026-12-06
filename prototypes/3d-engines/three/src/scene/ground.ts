// The ground: the map sketch and a grid on one plane, with what the weather does to it (cloud
// shadows travelling downwind, rain rings, snow cover, lightning), dissolving into the sky.

import * as THREE from 'three/webgpu';
import { abs, color, float, floor, Fn, fract, fwidth, hash, length, mix, positionWorld, screenUV, sin, smoothstep, texture, vec2, vec3, vec4 } from 'three/tsl';
import { model } from '../data';
import type { Palette } from '../palette';
import { SKETCH_HALF } from './textures';
import { u } from './uniforms';

export function ground(p: Palette, noise: THREE.Texture, map: THREE.Texture): THREE.Mesh {
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  const step = model.ground.step;

  material.colorNode = Fn(() => {
    const w = positionWorld.xz;
    const r = length(w);
    let col = mix(color(p.ground), color(p.groundFar), smoothstep(250, 1500, r)).toVar();

    // The sketch. Row 0 of the texture is north (-z).
    const at = w.add(SKETCH_HALF).div(SKETCH_HALF * 2);
    const s = texture(map, at);
    // The map appears from the middle out.
    const shown = smoothstep(0.0, 220.0, u.reveal.mul(1900).sub(r));
    const near = smoothstep(1350, 300, r).mul(0.75).add(0.25).mul(shown);
    col.assign(mix(col, color(p.street), s.r.mul(near).mul(0.62)));
    col.assign(mix(col, color(p.green), s.g.mul(near).mul(0.75)));
    col.assign(mix(col, color(p.water), s.b.mul(near).mul(0.95)));
    // The water lines shimmer.
    const shimmer = texture(noise, w.div(70).add(vec2(u.time.mul(0.12), u.time.mul(0.05)))).r;
    col.addAssign(color(p.water).mul(s.b.mul(smoothstep(0.55, 0.8, shimmer)).mul(0.8)));

    // A faint grid under the route.
    const cell = w.div(step);
    const line = abs(fract(cell.sub(0.5)).sub(0.5)).div(fwidth(cell));
    const grid = float(1).sub(line.x.min(line.y).min(1)).mul(smoothstep(820, 360, r)).mul(shown);
    col.assign(mix(col, color(p.street), grid.mul(0.13)));

    const drift = u.wind.mul(u.time.mul(u.windSpeed.mul(3.2).add(20)));
    // Cloud shadows travel downwind: the clearest sign of which way it blows.
    const sh = texture(noise, w.sub(drift).div(1100)).r;
    const shadow = smoothstep(0.46, 0.68, sh);
    col.mulAssign(float(1).sub(shadow.mul(0.18 + p.cloud * 0.28)));
    col.addAssign(color(p.sun).mul(float(1).sub(shadow).mul(0.018 * p.sunPower)));

    if (p.wet > 0) {
      // Puddle sheen, and rings where drops land: each cell of a lattice has its own drop on its own beat.
      const puddle = smoothstep(0.5, 0.72, texture(noise, w.div(520)).g);
      col.addAssign(color(p.skyLow).mul(puddle.mul(0.12)));
      for (const [size, offset] of [
        [44, 0],
        [67, 0.43],
      ]) {
        const c = w.div(size).add(offset);
        const id = floor(c);
        const seed = id.x.add(id.y.mul(311)).add(100000);
        const beat = u.time.mul(1.5).add(hash(seed));
        const turn = floor(beat);
        const life = fract(beat);
        const where = vec2(hash(seed.add(turn.mul(13))), hash(seed.add(turn.mul(29)))).mul(0.5).add(0.25);
        const d = length(fract(c).sub(where));
        // Only some cells catch a drop on any beat, so the rings never form a lattice.
        const falls = hash(seed.add(turn.mul(7)).add(3)).greaterThan(0.62).select(1, 0);
        const ring = smoothstep(0.045, 0.0, abs(d.sub(life.mul(0.18)))).mul(float(1).sub(life).pow(2)).mul(falls);
        col.addAssign(color(p.water).mul(ring.mul(0.6)).add(ring.mul(0.08)));
      }
    }
    if (p.snow > 0) {
      const cover = texture(noise, w.div(330)).r.mul(0.65).add(texture(noise, w.div(70)).g.mul(0.35));
      col.assign(mix(col, color('#dfe8f8'), smoothstep(0.5, 0.75, cover).mul(0.36)));
      // Glints.
      const c = w.div(9);
      const seed = floor(c).x.add(floor(c).y.mul(233)).add(70000);
      const glint = hash(seed).greaterThan(0.985).select(1, 0).mul(smoothstep(0.35, 0.0, length(fract(c).sub(0.5))));
      col.addAssign(vec3(1).mul(glint.mul(sin(u.time.mul(4).add(hash(seed.add(3)).mul(60))).max(0))));
    }
    col.addAssign(vec3(0.16, 0.15, 0.3).mul(u.flash).mul(float(0.5).add(sh)));

    // Into the sky: the far ground (the top of the screen) and its edges dissolve.
    const alpha = smoothstep(0.17, 0.42, screenUV.y).mul(smoothstep(2900, 1500, r));
    // Fog and haze take the distance.
    const haze = smoothstep(0.48, 0.2, screenUV.y).mul(0.5).add(p.fog * 0.22);
    col.assign(mix(col, color(p.haze), haze.min(0.85)));
    return vec4(col, alpha);
  })();

  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(7000, 7000).rotateX(-Math.PI / 2), material);
  mesh.renderOrder = 0;
  return mesh;
}
