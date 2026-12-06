// Fat lines with round ends, one quad per segment, a constant width in story pixels, drawn up to `uHead`.
// three's Line2 can't stop part-way along a segment, so this is our own.
import * as THREE from 'three';
import { HEIGHT, WIDTH } from '../data';

export type Segment = { a: THREE.Vector3; b: THREE.Vector3; s0: number; s1: number; color: THREE.Color };

export function segmentGeometry(segments: Segment[]): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const inst = (name: string, size: number, fill: (s: Segment) => number[]) =>
    g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(segments.flatMap(fill)), size));
  inst('aA', 3, (s) => s.a.toArray());
  inst('aB', 3, (s) => s.b.toArray());
  inst('aS', 2, (s) => [s.s0, s.s1]);
  inst('aColor', 3, (s) => s.color.toArray());
  g.instanceCount = segments.length;
  return g;
}

const vertex = /* glsl */ `
attribute vec3 aA, aB, aColor;
attribute vec2 aS;
uniform float uHead, uWidth;
varying vec2 vP, vA, vB;
varying vec3 vColor;
void main() {
  vColor = aColor;
  if (uHead <= aS.x) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float t = clamp((uHead - aS.x) / max(aS.y - aS.x, 1e-6), 0.0, 1.0);
  vec4 ca = projectionMatrix * modelViewMatrix * vec4(aA, 1.0);
  vec4 cb = projectionMatrix * modelViewMatrix * vec4(mix(aA, aB, t), 1.0);
  vec2 res = vec2(${WIDTH}.0, ${HEIGHT}.0);
  vec2 a = ca.xy / ca.w * res * 0.5, b = cb.xy / cb.w * res * 0.5;
  vec2 dir = length(b - a) > 1e-4 ? normalize(b - a) : vec2(1.0, 0.0);
  float h = uWidth * 0.5 + 1.5;
  vec2 p = mix(a - dir * h, b + dir * h, position.x) + vec2(-dir.y, dir.x) * position.y * h;
  vP = p; vA = a; vB = b;
  vec4 c = position.x < 0.5 ? ca : cb;
  gl_Position = vec4(p / (res * 0.5) * c.w, c.z, c.w);
}
`;

const fragment = /* glsl */ `
uniform float uWidth, uOpacity, uBoost, uSoft;
uniform vec3 uTint;
uniform float uTintMix;
varying vec2 vP, vA, vB;
varying vec3 vColor;
void main() {
  vec2 ab = vB - vA;
  float t = clamp(dot(vP - vA, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
  float d = length(vP - vA - ab * t);
  float a = smoothstep(uWidth * 0.5 + 0.8, uWidth * 0.5 * (1.0 - uSoft) - 0.8, d) * uOpacity;
  if (a < 0.003) discard;
  gl_FragColor = vec4(mix(vColor, uTint, uTintMix) * uBoost, a);
  #include <colorspace_fragment>
}
`;

export function lineMaterial(o: { width: number; opacity?: number; boost?: number; soft?: number; tint?: string; additive?: boolean }) {
  return new THREE.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: o.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: {
      uHead: { value: 0 },
      uWidth: { value: o.width },
      uOpacity: { value: o.opacity ?? 1 },
      uBoost: { value: o.boost ?? 1 },
      uSoft: { value: o.soft ?? 0 },
      uTint: { value: new THREE.Color(o.tint ?? '#000000') },
      uTintMix: { value: o.tint ? 1 : 0 },
    },
  });
}
