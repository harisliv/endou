// The whole race as a route object: each leg's line in its colour at its altitude, a curtain down to the
// ground that shows the climb, its shadow, and a bright head while it draws.
import { useLayoutEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { Model, Vec3 } from '../data';
import { v3 } from './glsl';
import { lineMaterial, segmentGeometry, type Segment } from './lines';

/** The line floats this far above the ground, so a flat leg doesn't merge into the map. */
const HOVER = 4;

const curtainVertex = /* glsl */ `
attribute vec3 aColor;
attribute float aS, aUp, aAlong;
varying vec3 vColor;
varying float vS, vUp, vAlong;
void main() {
  vColor = aColor; vS = aS; vUp = aUp; vAlong = aAlong;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
const curtainFragment = /* glsl */ `
uniform float uHead;
varying vec3 vColor;
varying float vS, vUp, vAlong;
void main() {
  if (vS > uHead) discard;
  float hatch = smoothstep(1.4, 0.4, abs(mod(vAlong, 14.0) - 7.0) / max(fwidth(vAlong), 1e-3));
  float a = 0.04 + pow(vUp, 2.0) * 0.36 + hatch * 0.22;
  gl_FragColor = vec4(vColor, a);
  #include <colorspace_fragment>
}
`;

function curtainGeometry(model: Model) {
  const pos: number[] = [], col: number[] = [], s: number[] = [], up: number[] = [], along: number[] = [];
  for (const leg of model.legs) {
    const c = new THREE.Color(leg.color);
    let run = 0;
    for (let k = 1; k < leg.path.length; k++) {
      const a = leg.path[k - 1], b = leg.path[k];
      const len = Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1]);
      const corners: [Vec3, number, number, number][] = [
        [[a.p[0], a.p[1], 0], 0, a.s, run],
        [[a.p[0], a.p[1], a.p[2] + HOVER], 1, a.s, run],
        [[b.p[0], b.p[1], b.p[2] + HOVER], 1, b.s, run + len],
        [[b.p[0], b.p[1], 0], 0, b.s, run + len],
      ];
      for (const n of [0, 1, 2, 0, 2, 3]) {
        const [p, u, ss, al] = corners[n];
        pos.push(...v3(...p).toArray());
        col.push(c.r, c.g, c.b);
        s.push(ss);
        up.push(u);
        along.push(al);
      }
      run += len;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aColor', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aS', new THREE.Float32BufferAttribute(s, 1));
  g.setAttribute('aUp', new THREE.Float32BufferAttribute(up, 1));
  g.setAttribute('aAlong', new THREE.Float32BufferAttribute(along, 1));
  return g;
}

export function headPoint(model: Model, head: number): { p: Vec3; color: string } | null {
  const i = Math.min(model.legs.length - 1, Math.floor(head));
  const leg = model.legs[i];
  if (head <= 0 || head >= model.legs.length) return null;
  const k = leg.path.findIndex((q) => q.s >= head);
  if (k <= 0) return { p: leg.path[0].p, color: leg.color };
  const a = leg.path[k - 1], b = leg.path[k];
  const u = (head - a.s) / Math.max(1e-6, b.s - a.s);
  return { p: [0, 1, 2].map((n) => a.p[n] + (b.p[n] - a.p[n]) * u) as Vec3, color: leg.color };
}

export function Route({ model, head }: { model: Model; head: number }) {
  const parts = useMemo(() => {
    const build = (lift: (p: Vec3) => number): Segment[] =>
      model.legs.flatMap((leg) => {
        const color = new THREE.Color(leg.color);
        return leg.path.slice(1).map((b, k) => {
          const a = leg.path[k];
          return { a: v3(a.p[0], a.p[1], lift(a.p)), b: v3(b.p[0], b.p[1], lift(b.p)), s0: a.s, s1: b.s, color };
        });
      });
    const air = segmentGeometry(build((p) => p[2] + HOVER));
    const ground = segmentGeometry(build(() => 0.5));
    return {
      air,
      ground,
      shadow: lineMaterial({ width: 18, opacity: 0.42, soft: 0.9, tint: '#000000' }),
      glow: lineMaterial({ width: 34, opacity: 0.2, soft: 1, additive: false }),
      casing: lineMaterial({ width: 12, opacity: 0.85, tint: '#04101c' }),
      core: lineMaterial({ width: 7, boost: 1.45 }),
      shine: lineMaterial({ width: 2, opacity: 0.75, tint: '#ffffff' }),
      curtain: curtainGeometry(model),
      curtainMaterial: new THREE.ShaderMaterial({
        vertexShader: curtainVertex,
        fragmentShader: curtainFragment,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        side: THREE.DoubleSide,
        uniforms: { uHead: { value: 0 } },
      }),
    };
  }, [model]);
  useLayoutEffect(() => {
    for (const m of [parts.shadow, parts.glow, parts.casing, parts.core, parts.shine, parts.curtainMaterial])
      m.uniforms.uHead.value = head;
  });
  // The head's spark, as a degenerate segment: a round dot.
  const spark = useMemo(
    () => ({
      geometry: segmentGeometry([{ a: new THREE.Vector3(), b: new THREE.Vector3(), s0: 0, s1: 1, color: new THREE.Color() }]),
      halo: lineMaterial({ width: 64, opacity: 0.55, soft: 1, boost: 1.6, additive: true }),
      dot: lineMaterial({ width: 18, boost: 3, tint: '#ffffff' }),
    }),
    [],
  );
  const at = headPoint(model, head);
  useLayoutEffect(() => {
    spark.halo.uniforms.uHead.value = spark.dot.uniforms.uHead.value = at ? 1 : 0;
    if (!at) return;
    const p = v3(at.p[0], at.p[1], at.p[2] + HOVER);
    for (const name of ['aA', 'aB']) {
      const attr = spark.geometry.getAttribute(name) as THREE.InstancedBufferAttribute;
      attr.setXYZ(0, p.x, p.y, p.z);
      attr.needsUpdate = true;
    }
    const colour = new THREE.Color(at.color);
    const attr = spark.geometry.getAttribute('aColor') as THREE.InstancedBufferAttribute;
    attr.setXYZ(0, colour.r, colour.g, colour.b);
    attr.needsUpdate = true;
  });
  return (
    <group>
      <mesh geometry={parts.ground} material={parts.shadow} frustumCulled={false} renderOrder={1} />
      <mesh geometry={parts.curtain} material={parts.curtainMaterial} frustumCulled={false} renderOrder={2} />
      <mesh geometry={parts.air} material={parts.glow} frustumCulled={false} renderOrder={4} />
      <mesh geometry={parts.air} material={parts.casing} frustumCulled={false} renderOrder={5} />
      <mesh geometry={parts.air} material={parts.core} frustumCulled={false} renderOrder={6} />
      <mesh geometry={parts.air} material={parts.shine} frustumCulled={false} renderOrder={7} />
      <mesh geometry={spark.geometry} material={spark.halo} frustumCulled={false} renderOrder={8} />
      <mesh geometry={spark.geometry} material={spark.dot} frustumCulled={false} renderOrder={9} />
    </group>
  );
}
