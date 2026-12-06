// The race in 3D: a lit tube per leg that draws on, a curtain of light down to the ground, its
// shadow, a mirror image when the ground is wet, the drawing head and the transition markers.

import * as THREE from 'three/webgpu';
import { abs, attribute, cameraPosition, color, dot, float, Fn, fract, If, Discard, normalize, normalWorld, positionLocal, positionWorld, sin, smoothstep, uniform, uv, vec3, vec4 } from 'three/tsl';
import { clamp01, legHead, legs, model, type StoryLeg } from '../data';
import type { Palette } from '../palette';
import { u } from './uniforms';

const RADIUS = 3.1;
const SIDES = 10;

/** Points evenly spaced along a leg in three.js space (y up), with a light smoothing of GPS jitter. */
function resample(path: StoryLeg['path'], spacing = 2.5): THREE.Vector3[] {
  const pts = path.map(({ p }) => new THREE.Vector3(p[0], p[2], -p[1]));
  if (pts.length < 2) return pts;
  const out = [pts[0].clone()];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const len = a.distanceTo(b);
    let d = spacing - carry;
    while (d <= len) {
      out.push(a.clone().lerp(b, d / len));
      d += spacing;
    }
    carry = (carry + len) % spacing;
  }
  out.push(pts[pts.length - 1].clone());
  for (let pass = 0; pass < 2; pass++)
    for (let i = 1; i < out.length - 1; i++) out[i].multiplyScalar(2).add(out[i - 1]).add(out[i + 1]).multiplyScalar(0.25);
  return out;
}

/** A tube along points; `along` is each vertex's share of the length, which the head cuts at. */
function tube(pts: THREE.Vector3[], along: number[], radius: number): THREE.BufferGeometry {
  const position: number[] = [];
  const normal: number[] = [];
  const share: number[] = [];
  const index: number[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  const tangent = new THREE.Vector3();
  const side = new THREE.Vector3(1, 0, 0);
  const lift = new THREE.Vector3();
  for (let i = 0; i < pts.length; i++) {
    tangent.subVectors(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]).normalize();
    const s = new THREE.Vector3().crossVectors(tangent, up);
    if (s.lengthSq() > 1e-4) side.copy(s.normalize());
    lift.crossVectors(side, tangent).normalize();
    for (let k = 0; k < SIDES; k++) {
      const a = (k / SIDES) * Math.PI * 2;
      const n = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(lift, Math.sin(a));
      position.push(pts[i].x + n.x * radius, pts[i].y + n.y * radius, pts[i].z + n.z * radius);
      normal.push(n.x, n.y, n.z);
      share.push(along[i]);
    }
    if (i)
      for (let k = 0; k < SIDES; k++) {
        const a = (i - 1) * SIDES + k;
        const b = (i - 1) * SIDES + ((k + 1) % SIDES);
        index.push(a, a + SIDES, b, b, a + SIDES, b + SIDES);
      }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('along', new THREE.Float32BufferAttribute(share, 1));
  g.setIndex(index);
  return g;
}

/** A ribbon from the ground up to the route. uv: x along, y 0 at the ground and 1 at the route. */
function curtain(pts: THREE.Vector3[], along: number[]): THREE.BufferGeometry {
  const position: number[] = [];
  const uvs: number[] = [];
  const share: number[] = [];
  const index: number[] = [];
  let run = 0;
  pts.forEach((p, i) => {
    if (i) run += p.distanceTo(pts[i - 1]);
    position.push(p.x, 0.3, p.z, p.x, p.y, p.z);
    uvs.push(run, 0, run, 1);
    share.push(along[i], along[i]);
    if (i) {
      const a = (i - 1) * 2;
      index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('along', new THREE.Float32BufferAttribute(share, 1));
  g.setIndex(index);
  return g;
}

const cut = (head: ReturnType<typeof uniform<'float', number>>) => {
  If(attribute('along', 'float').greaterThan(head), () => {
    Discard();
  });
};

export function route(p: Palette, overview: { reflections: boolean }) {
  const group = new THREE.Group();
  const updates: ((frame: number) => void)[] = [];
  const headGeometry = new THREE.SphereGeometry(1, 20, 14);

  for (const leg of legs) {
    if (leg.leg.kind === 'transition') continue;
    const pts = resample(leg.path);
    if (pts.length < 2) continue;
    const length: number[] = [0];
    for (let i = 1; i < pts.length; i++) length.push(length[i - 1] + pts[i].distanceTo(pts[i - 1]));
    const total = length[length.length - 1] || 1;
    const along = length.map((l) => l / total);
    const head = uniform(0);
    const drawing = uniform(0);
    const hue = color(leg.color);
    // The swim is a small knot beside a 40 km ride: a finer line keeps its shape.
    const radius = leg.leg.kind === 'swim' ? 2 : RADIUS;
    // The bike and run leave from under their own curtains; the swim draws over them so it never hides.
    const onTop = leg.leg.kind === 'swim';

    // A dark sleeve keeps the line readable over bright fog and snow.
    const sleeve = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, transparent: onTop, depthTest: !onTop });
    sleeve.colorNode = Fn(() => {
      cut(head);
      return color('#030712');
    })();
    const sleeveMesh = new THREE.Mesh(tube(pts, along, radius + 1.5), sleeve);
    sleeveMesh.renderOrder = onTop ? 3.1 : 0;
    group.add(sleeveMesh);

    const core = new THREE.MeshBasicNodeMaterial({ transparent: onTop, depthTest: !onTop });
    core.colorNode = Fn(() => {
      cut(head);
      const view = normalize(cameraPosition.sub(positionWorld));
      const face = dot(normalWorld, view).max(0);
      // Hot behind the head while it draws, and a slow pulse travelling along afterwards.
      const behind = head.sub(attribute('along', 'float'));
      const hot = smoothstep(0.12, 0.0, behind).mul(drawing);
      const pulse = smoothstep(0.93, 1.0, fract(attribute('along', 'float').mul(total / 380).sub(u.time.mul(0.55))));
      const lit = float(0.72).add(face.mul(0.4)).add(normalWorld.y.max(0).mul(0.22));
      return hue.mul(lit.add(hot.mul(1.4)).add(pulse.mul(0.55))).add(vec3(hot.mul(0.5)));
    })();
    const coreMesh = new THREE.Mesh(tube(pts, along, radius), core);
    coreMesh.renderOrder = onTop ? 3.2 : 3;
    group.add(coreMesh);

    const glass = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
    glass.colorNode = Fn(() => {
      cut(head);
      const up = uv().y;
      const stripe = smoothstep(0.82, 1.0, abs(fract(uv().x.div(15)).sub(0.5)).mul(2));
      const a = up.mul(up).mul(0.42).add(0.05).add(stripe.mul(up.mul(0.3).add(0.08)));
      return vec4(hue, a);
    })();
    const glassMesh = new THREE.Mesh(curtain(pts, along), glass);
    glassMesh.renderOrder = 2;
    group.add(glassMesh);

    const shadow = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    shadow.colorNode = Fn(() => {
      cut(head);
      return vec4(hue.mul(0.75), 0.5);
    })();
    const flat = new THREE.Mesh(tube(pts.map((v) => new THREE.Vector3(v.x, 0.4, v.z)), along, radius * 0.75), shadow);
    flat.scale.y = 0.12;
    flat.renderOrder = 1;
    group.add(flat);

    if (overview.reflections) {
      const mirror = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
      mirror.colorNode = Fn(() => {
        cut(head);
        const depth = positionWorld.y.negate();
        // Broken up by ripples, so it reads as a wet surface and not as a second route.
        const ripple = sin(positionWorld.x.mul(0.21).add(positionWorld.z.mul(0.37)).add(u.time.mul(5))).mul(0.5).add(0.5);
        return vec4(hue, smoothstep(200, 0, depth).mul(ripple.mul(ripple)).mul(0.09));
      })();
      mirror.positionNode = positionLocal.add(vec3(sin(positionLocal.y.mul(0.17).add(positionLocal.z.mul(0.09)).add(u.time.mul(7))).mul(3.5), 0, 0));
      const image = new THREE.Mesh(tube(pts, along, radius * 1.4), mirror);
      image.scale.y = -1;
      image.renderOrder = 1;
      group.add(image);
    }

    // The head: a bright bead with a soft shell and a beam to the ground.
    const bead = new THREE.Mesh(headGeometry, new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(leg.color).multiplyScalar(1.2).addScalar(1.1) }));
    const shellMaterial = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    shellMaterial.colorNode = Fn(() => {
      const face = dot(normalWorld, normalize(cameraPosition.sub(positionWorld))).max(0);
      return vec4(hue, face.pow(3).mul(0.7));
    })();
    const shell = new THREE.Mesh(headGeometry, shellMaterial);
    shell.renderOrder = 4;
    group.add(bead, shell);

    if (onTop) {
      // A sonar ring on the water: the swim is small, so the eye is led to it.
      const pulse = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false });
      const strength = uniform(0);
      pulse.colorNode = vec4(hue, strength);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 64).rotateX(-Math.PI / 2), pulse);
      ring.renderOrder = 3;
      const centre = pts.reduce((c, q) => c.add(q), new THREE.Vector3()).divideScalar(pts.length);
      ring.position.set(centre.x, 1, centre.z);
      group.add(ring);
      updates.push((frame) => {
        const t = (frame - leg.from) / 30;
        const life = t % 1;
        ring.visible = t > 0 && frame < leg.to + 6;
        ring.scale.setScalar(26 + life * 90);
        strength.value = (1 - life) * 0.9;
      });
    }

    updates.push((frame) => {
      const h = legHead(leg, frame);
      head.value = h <= 0 ? -1 : h;
      const moving = h > 0 && h < 1;
      drawing.value = moving ? 1 : clamp01(1 - (frame - leg.to) / 12);
      bead.visible = shell.visible = moving;
      if (!moving) return;
      const at = h * total;
      let i = 1;
      while (i < length.length - 1 && length[i] < at) i++;
      bead.position.copy(pts[i - 1]).lerp(pts[i], clamp01((at - length[i - 1]) / (length[i] - length[i - 1] || 1)));
      shell.position.copy(bead.position);
      const beat = 1 + Math.sin(frame * 0.5) * 0.12;
      bead.scale.setScalar(radius * 2);
      shell.scale.setScalar(radius * 7 * beat);
    });
  }

  // Transitions: a post with a ring on the ground where the athlete changed sport.
  for (const leg of legs.filter((l) => l.leg.kind === 'transition')) {
    const at = leg.path[0]?.p ?? [0, 0, 0];
    const marker = new THREE.Group();
    marker.position.set(at[0], 0, -at[1]);
    const white = new THREE.MeshBasicNodeMaterial({ color: new THREE.Color('#ffffff') });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(9, 1.3, 8, 40).rotateX(Math.PI / 2), white);
    const height = Math.max(model.height * 0.12, at[2]) + (leg.leg.label === 'T1' ? 48 : 22);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, height, 8), white);
    post.position.y = height / 2;
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(7), white);
    gem.position.y = height + 6;
    marker.add(ring, post, gem);
    group.add(marker);
    updates.push((frame) => {
      const k = clamp01((frame - leg.from) / 10);
      marker.visible = k > 0;
      marker.scale.setScalar(1 - Math.pow(1 - k, 3));
      gem.rotation.y = frame * 0.06;
    });
  }

  return { group, update: (frame: number) => updates.forEach((f) => f(frame)) };
}
