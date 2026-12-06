// The air over the route, all on the GPU and all a pure function of time: wind streaks travelling in
// the true direction, rain, snow, and banks of ground fog.

import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, color, cross, float, Fn, length, mod, normalize, positionGeometry, positionWorld, screenUV, sin, smoothstep, texture, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { Palette } from '../palette';
import { seeded } from '../random';
import { u } from './uniforms';

/** A strip of `segments` quads with x 0..1 along it and y -1/1 across, repeated `count` times with a seed each. */
function swarm(count: number, segments: number, seed: number): THREE.InstancedBufferGeometry {
  const position: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= segments; i++) {
    position.push(i / segments, -1, 0, i / segments, 1, 0);
    if (i) {
      const a = (i - 1) * 2;
      index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const rnd = seeded(seed);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, rnd), 4));
  g.setIndex(index);
  g.instanceCount = count;
  return g;
}

function particles(geometry: THREE.InstancedBufferGeometry, material: THREE.MeshBasicNodeMaterial, order = 5): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = order;
  return mesh;
}

const soft = () => new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });

/** Streamlines: long tapering ribbons that meander slightly, heading where the wind blows to. */
export function wind(p: Palette, kmh: number): THREE.Mesh {
  const SEGMENTS = 22;
  const material = soft();
  material.blending = THREE.AdditiveBlending;
  const LENGTH = 1900;
  const WIDE = 1700;
  const seed = attribute('seed', 'vec4');
  const t = positionGeometry.x;
  const side = positionGeometry.y;
  // A light breeze still moves; a gale streaks.
  const speed = float(70 + kmh * 9).mul(seed.w.mul(0.7).add(0.65));
  const tail = float(70 + kmh * 5).mul(seed.w.mul(0.8).add(0.6));
  const head = mod(seed.x.mul(LENGTH).add(u.time.mul(speed)), LENGTH).sub(LENGTH / 2);
  const along = head.sub(t.mul(tail));
  const across = seed.y
    .sub(0.5)
    .mul(WIDE)
    .add(sin(along.mul(0.011).add(seed.z.mul(31))).mul(17))
    .add(sin(along.mul(0.027).add(seed.w.mul(47))).mul(6));
  const high = seed.z.mul(seed.z).mul(230).add(5).add(sin(along.mul(0.013).add(seed.y.mul(19))).mul(5));
  const dir = vec3(u.wind.x, 0, u.wind.y);
  const perp = vec3(u.wind.y.negate(), 0, u.wind.x);
  const width = float(1).sub(t).mul(seed.x.mul(seed.x).mul(3.2).add(0.7));
  material.positionNode = dir.mul(along).add(perp.mul(across.add(side.mul(width)))).add(vec3(0, high, 0));
  const fade = varying(
    smoothstep(LENGTH / 2, LENGTH * 0.28, head.abs()).mul(float(1).sub(t).pow(2.2)).mul(seed.x.mul(seed.x).mul(-0.55).add(1)),
  );
  // Gusts: bands of stronger air that themselves travel downwind.
  const gust = varying(sin(along.mul(0.006).sub(u.time.mul(2.1)).add(across.mul(0.0035))).mul(0.5).add(0.5).pow(2).mul(0.85).add(0.35));
  material.colorNode = Fn(() => {
    const top = smoothstep(0.13, 0.34, screenUV.y);
    return vec4(color(p.wind), fade.mul(gust).mul(top).mul(0.68).min(1));
  })();
  return particles(swarm(430, SEGMENTS, 3), material);
}

const BOX = 1800;
const CEILING = 650;

export function rain(p: Palette, kmh: number, heavy: number): THREE.Mesh {
  const material = soft();
  const seed = attribute('seed', 'vec4');
  const t = positionGeometry.x;
  const side = positionGeometry.y;
  const lean = 60 + kmh * 11;
  const fall = 760;
  const velocity = vec3(u.wind.x.mul(lean), -fall, u.wind.y.mul(lean));
  const secs = u.time.mul(seed.w.mul(0.35).add(0.85));
  const y = mod(seed.y.mul(CEILING).sub(secs.mul(fall)), CEILING);
  const x = mod(seed.x.mul(BOX).add(u.wind.x.mul(lean).mul(secs)), BOX).sub(BOX / 2);
  const z = mod(seed.z.mul(BOX).add(u.wind.y.mul(lean).mul(secs)), BOX).sub(BOX / 2);
  const point = vec3(x, y, z).sub(velocity.mul(t.mul(seed.w.mul(0.025).add(0.032))));
  const out = normalize(cross(velocity, cameraPosition.sub(point)));
  material.positionNode = point.add(out.mul(side.mul(0.75)));
  const fade = varying(float(1).sub(t).mul(smoothstep(0, 60, y)).mul(seed.w.mul(0.5).add(0.5)));
  material.colorNode = vec4(color('#cfe4ff'), fade.mul(0.55 * heavy));
  return particles(swarm(5200, 1, 5), material);
}

export function snow(kmh: number): THREE.Mesh {
  const material = soft();
  const seed = attribute('seed', 'vec4');
  const drift = 14 + kmh * 4;
  const secs = u.time.mul(seed.w.mul(0.5).add(0.75));
  const y = mod(seed.y.mul(CEILING).sub(secs.mul(62)), CEILING);
  const x = mod(seed.x.mul(BOX).add(u.wind.x.mul(drift).mul(secs)), BOX)
    .sub(BOX / 2)
    .add(sin(u.time.mul(1.3).add(seed.z.mul(50))).mul(14));
  const z = mod(seed.z.mul(BOX).add(u.wind.y.mul(drift).mul(secs)), BOX)
    .sub(BOX / 2)
    .add(sin(u.time.mul(1.1).add(seed.x.mul(70))).mul(14));
  const centre = vec3(x, y, z);
  // A square facing the camera.
  const forward = normalize(cameraPosition.sub(centre));
  const right = normalize(cross(vec3(0, 1, 0), forward));
  const up = cross(forward, right);
  const size = seed.w.mul(seed.w).mul(3.6).add(1.5);
  const corner = vec2(positionGeometry.x.mul(2).sub(1), positionGeometry.y);
  material.positionNode = centre.add(right.mul(corner.x).add(up.mul(corner.y)).mul(size));
  const at = varying(corner);
  const fade = varying(smoothstep(0, 40, y).mul(seed.y.mul(0.4).add(0.6)));
  material.colorNode = vec4(color('#ffffff'), smoothstep(1, 0.25, length(at)).mul(fade).mul(0.9));
  return particles(swarm(3600, 1, 7), material);
}

/** Banks of fog at a few heights, drifting downwind; the higher parts of the route stand clear of them. */
export function fog(p: Palette, noise: THREE.Texture, strength: number): THREE.Group {
  const group = new THREE.Group();
  [6, 18, 32, 50, 72].forEach((height, k) => {
    const material = soft();
    material.colorNode = Fn(() => {
      const w = positionWorld.xz;
      const drift = u.wind.mul(u.time.mul(u.windSpeed.mul(2.2).add(14 + k * 5)));
      const a = texture(noise, w.sub(drift).div(760).add(k * 0.21)).r;
      const b = texture(noise, w.sub(drift.mul(1.4)).div(290).add(k * 0.37)).g;
      const bank = smoothstep(0.4, 0.78, a.mul(0.68).add(b.mul(0.32)));
      const edges = smoothstep(1500, 700, length(w)).mul(smoothstep(0.14, 0.4, screenUV.y));
      return vec4(color(p.haze).add(u.flash.mul(0.2)), bank.mul(edges).mul(strength * (0.34 - k * 0.035)));
    })();
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(3200, 3200).rotateX(-Math.PI / 2), material);
    plane.position.y = height;
    plane.renderOrder = 4;
    group.add(plane);
  });
  return group;
}

/** Soft cloud puffs floating over the edges of the scene, drifting downwind. */
export function puffs(p: Palette, noise: THREE.Texture, amount: number): THREE.Mesh {
  const material = soft();
  const seed = attribute('seed', 'vec4');
  const SPAN = 2200;
  const speed = u.windSpeed.mul(3.2).add(20);
  const along = mod(seed.x.mul(SPAN).add(u.time.mul(speed)), SPAN).sub(SPAN / 2);
  const across = seed.y.sub(0.5).mul(1900);
  const centre = vec3(u.wind.x.mul(along).sub(u.wind.y.mul(across)), seed.z.mul(90).add(270), u.wind.y.mul(along).add(u.wind.x.mul(across)));
  const forward = normalize(cameraPosition.sub(centre));
  const right = normalize(cross(vec3(0, 1, 0), forward));
  const up = cross(forward, right);
  const corner = vec2(positionGeometry.x.mul(2).sub(1), positionGeometry.y);
  const size = seed.w.mul(110).add(90);
  material.positionNode = centre.add(right.mul(corner.x.mul(1.7)).add(up.mul(corner.y.mul(0.75))).mul(size));
  const at = varying(corner);
  const id = varying(seed.zw);
  const edge = varying(smoothstep(SPAN / 2, SPAN * 0.3, along.abs()));
  material.colorNode = Fn(() => {
    const n = texture(noise, at.mul(0.11).add(id.mul(7))).r;
    const shape = smoothstep(1, 0.0, length(at).add(float(0.55).sub(n).mul(0.9)));
    const shade = color(p.cloudColor).mul(at.y.mul(0.22).add(0.86)).add(u.flash.mul(0.4));
    return vec4(shade, shape.mul(edge).mul(amount));
  })();
  return particles(swarm(26, 1, 23), material, 6);
}
