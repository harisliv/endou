// The Babylon scene. `render(frame)` sets every uniform, matrix and draw range from the frame number alone.

import { Engine } from '@babylonjs/core/Engines/engine';
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import { WebGPUEngine } from '@babylonjs/core/Engines/webgpuEngine';
import '@babylonjs/core/Engines/Extensions/engine.dynamicTexture';
import '@babylonjs/core/Engines/WebGPU/Extensions/engine.dynamicTexture';
import { Scene } from '@babylonjs/core/scene';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Matrix, Vector3, Vector4 } from '@babylonjs/core/Maths/math.vector';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { CreateGreasedLine } from '@babylonjs/core/Meshes/Builders/greasedLineBuilder';
import { GreasedLineMeshMaterialType } from '@babylonjs/core/Materials/GreasedLine/greasedLineMaterialInterfaces';
import type { IGreasedLineMaterial } from '@babylonjs/core/Materials/GreasedLine/greasedLineMaterialInterfaces';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { ShaderLanguage } from '@babylonjs/core/Materials/shaderLanguage';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { GlowLayer } from '@babylonjs/core/Layers/glowLayer';
import '@babylonjs/core/Layers/effectLayerSceneComponent';
import './shaders';
import {
  FPS,
  H,
  W,
  ground as sketchLayers,
  legs,
  lightning,
  mixHex,
  model,
  palette,
  progress,
  seeded,
  viewFor,
  windVector,
  clamp,
  type Conditions,
} from './data';
import { project, type View } from '../../../../packages/core/src/story/scenes/perspective';
import type { SketchLayer, Vec3 } from '../../../../packages/core/src/story/wire';

export type Renderer = {
  canvas: HTMLCanvasElement;
  api: 'webgpu' | 'webgl2';
  gpu: string;
  render(frame: number): void;
  ready(): Promise<void>;
  stats(): { meshes: number; vertices: number };
  dispose(): void;
};

/** Route space is x east, y north, z up; Babylon is x east, y up, z north. */
const bv = (p: Vec3 | [number, number, number]) => new Vector3(p[0], p[2], p[1]);
const color = (hex: string) => Color3.FromHexString(hex);
const vec4 = (hex: string, a = 1) => {
  const c = color(hex);
  return new Vector4(c.r, c.g, c.b, a);
};

async function createEngine(forceGl: boolean): Promise<{ engine: AbstractEngine; canvas: HTMLCanvasElement; api: 'webgpu' | 'webgl2'; gpu: string }> {
  const make = () => {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    return c;
  };
  if (!forceGl && (await WebGPUEngine.IsSupportedAsync)) {
    try {
      const canvas = make();
      const engine = new WebGPUEngine(canvas, { antialias: true, adaptToDeviceRatio: false });
      await engine.initAsync();
      engine.setSize(W, H);
      const adapter = await (navigator as any).gpu.requestAdapter();
      const i = adapter?.info ?? {};
      const gpu = `WebGPU ${[i.vendor, i.architecture, i.device, i.description].filter(Boolean).join(' ') || 'adapter'}${i.isFallbackAdapter || adapter?.isFallbackAdapter ? ' (fallback)' : ''}`;
      return { engine, canvas, api: 'webgpu', gpu };
    } catch (e) {
      console.warn('WebGPU failed, using WebGL2', e);
    }
  }
  const canvas = make();
  const engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true, powerPreference: 'high-performance' }, false);
  if (engine.webGLVersion < 2) throw new Error('This browser has no WebGL2.');
  engine.setSize(W, H);
  const gl = (engine as Engine)._gl as WebGL2RenderingContext;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = `WebGL2 ${info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)}`;
  return { engine, canvas, api: 'webgl2', gpu };
}

/**
 * The same pinhole camera as core's `project`, as a Babylon view and off-centre projection, so the 2D overlay's
 * labels land exactly on the 3D geometry.
 */
function cameraMatrices(v: View, zeroToOne: boolean) {
  const c = Math.cos(v.yaw);
  const s = Math.sin(v.yaw);
  const cp = Math.cos(v.pitch);
  const sp = Math.sin(v.pitch);
  const view = Matrix.FromValues(c, s * sp, s * cp, 0, 0, cp, -sp, 0, -s, c * sp, c * cp, 0, 0, 0, v.dist, 1);
  const near = 20;
  const far = 20000;
  const A = zeroToOne ? far / (far - near) : (far + near) / (far - near);
  const B = zeroToOne ? (-far * near) / (far - near) : (-2 * far * near) / (far - near);
  const proj = Matrix.FromValues(
    (2 * v.focal) / W, 0, 0, 0,
    0, (2 * v.focal) / H, 0, 0,
    (2 * v.cx) / W - 1, 1 - (2 * v.cy) / H, A, 1,
    0, 0, B, 0,
  );
  const position = new Vector3(-v.dist * cp * s, v.dist * sp, -v.dist * cp * c);
  return { view, proj, position };
}

/** The map sketch drawn once into a texture: red = roads, green = water, blue = parks. */
function mapTexture(scene: Scene) {
  const all: SketchLayer[] = [sketchLayers.near, sketchLayers.far, sketchLayers.edge];
  let x0 = -900;
  let y0 = -900;
  let x1 = 900;
  let y1 = 900;
  for (const layer of all)
    for (const kind of ['major', 'water', 'green'] as const)
      for (const l of layer[kind])
        for (let k = 0; k < l.length; k += 2) {
          x0 = Math.min(x0, l[k]);
          x1 = Math.max(x1, l[k]);
          y0 = Math.min(y0, l[k + 1]);
          y1 = Math.max(y1, l[k + 1]);
        }
  [x0, y0, x1, y1] = [Math.max(x0, -2048), Math.max(y0, -2048), Math.min(x1, 2048), Math.min(y1, 2048)];
  const scale = Math.min(1.15, 3072 / Math.max(x1 - x0, y1 - y0));
  const size = { width: Math.ceil((x1 - x0) * scale), height: Math.ceil((y1 - y0) * scale) };
  const tex = new DynamicTexture('map', size, scene, true, Texture.TRILINEAR_SAMPLINGMODE);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, size.width, size.height);
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const trace = (xy: number[]) => {
    for (let k = 0; k < xy.length; k += 2) {
      const x = (xy[k] - x0) * scale;
      const y = (y1 - xy[k + 1]) * scale;
      if (k) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
  };
  for (const layer of all) {
    const fade = layer === sketchLayers.near ? 1 : 0.6;
    const paint = (ls: number[][], rgb: string, width: number) => {
      if (!ls.length) return;
      ctx.strokeStyle = rgb;
      ctx.lineWidth = width * scale;
      ctx.beginPath();
      for (const l of ls) trace(l);
      ctx.stroke();
    };
    ctx.fillStyle = `rgb(0,0,${Math.round(150 * fade)})`;
    for (const ring of layer.area) {
      ctx.beginPath();
      trace(ring);
      ctx.closePath();
      ctx.fill();
    }
    paint(layer.green, `rgb(0,0,${Math.round(230 * fade)})`, 1.3);
    paint(layer.street, `rgb(${Math.round(90 * fade)},0,0)`, 1);
    paint(layer.major, `rgb(${Math.round(170 * fade)},0,0)`, 1.7);
    paint(layer.water, `rgb(0,${Math.round(225 * fade)},0)`, 2);
  }
  tex.update(true);
  tex.anisotropicFilteringLevel = 16;
  tex.wrapU = tex.wrapV = Texture.CLAMP_ADDRESSMODE;
  return { tex, rect: new Vector4(x0, y0, size.width / scale, size.height / scale) };
}

export async function createRenderer(cond: Conditions, forceGl = false): Promise<Renderer> {
  const { engine, canvas, api, gpu } = await createEngine(forceGl);
  const lang = api === 'webgpu' ? ShaderLanguage.WGSL : ShaderLanguage.GLSL;
  const pal = palette(cond);
  const wind = windVector(cond.windFrom);
  // World units per second: a calm day still drifts, a gale streaks.
  const windSpeed = 55 + cond.wind * 8;

  const scene = new Scene(engine);
  scene.useRightHandedSystem = false;
  scene.clearColor = Color4.FromHexString(`${pal.ground}ff`);
  scene.skipPointerMovePicking = true;
  const camera = new FreeCamera('cam', new Vector3(0, 1000, -1000), scene);
  camera.setTarget(Vector3.Zero());
  camera.inputs.clear();
  // Depth is only cleared between the sky, the ground and everything standing on it.
  scene.setRenderingAutoClearDepthStencil(1, true);
  scene.setRenderingAutoClearDepthStencil(2, true);

  const shader = (name: string, attributes: string[], uniforms: string[], samplers: string[] = [], blend = true) => {
    const m = new ShaderMaterial(name, scene, { vertex: name, fragment: name }, {
      attributes,
      uniforms,
      samplers,
      needAlphaBlending: blend,
      shaderLanguage: lang,
    });
    m.backFaceCulling = false;
    if (blend) m.disableDepthWrite = true;
    return m;
  };
  const raw = (name: string, positions: number[], indices: number[], uvs?: number[], uvs2?: number[]) => {
    const mesh = new Mesh(name, scene);
    const data = new VertexData();
    data.positions = positions;
    data.indices = indices;
    if (uvs) data.uvs = uvs;
    if (uvs2) data.uvs2 = uvs2;
    data.applyToMesh(mesh, true);
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.renderingGroupId = 2;
    return mesh;
  };

  // ---- sky ----
  const sky = raw('sky', [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], [0, 1, 2, 0, 2, 3]);
  sky.renderingGroupId = 0;
  const skyMat = shader('sky', ['position'], ['uTop', 'uHorizon', 'uGround', 'uCloud', 'uA', 'uB'], [], false);
  skyMat.disableDepthWrite = true;
  skyMat.setVector4('uTop', vec4(pal.top));
  skyMat.setVector4('uHorizon', vec4(pal.horizon));
  skyMat.setVector4('uGround', vec4(pal.ground));
  skyMat.setVector4('uCloud', vec4(pal.cloud));
  sky.material = skyMat;

  // ---- ground ----
  const G = 5200;
  const floor = raw('ground', [-G, 0, -G, G, 0, -G, G, 0, G, -G, 0, G], [0, 1, 2, 0, 2, 3]);
  floor.renderingGroupId = 1;
  const map = mapTexture(scene);
  const groundMat = shader(
    'ground',
    ['position'],
    ['viewProjection', 'uRect', 'uGround', 'uGlow', 'uLine', 'uWater', 'uPark', 'uCloud', 'uA', 'uB', 'uC'],
    ['mapTex'],
  );
  groundMat.setTexture('mapTex', map.tex);
  groundMat.setVector4('uRect', map.rect);
  for (const [u, hex] of [['uGround', pal.ground], ['uGlow', pal.glow], ['uLine', pal.line], ['uWater', pal.water], ['uPark', pal.park], ['uCloud', pal.cloud]]) groundMat.setVector4(u, vec4(hex));
  floor.material = groundMat;

  // ---- route: GreasedLine per leg, its shadow on the ground and a curtain down to it ----
  const glow = new GlowLayer('glow', scene, { mainTextureRatio: 0.5, blurKernelSize: 36 });
  glow.intensity = cond.night ? 0.75 : 0.42;
  const glowing = (mesh: Mesh) => {
    glow.addIncludedOnlyMesh(mesh);
    glow.referenceMeshToUseItsOwnMaterial(mesh);
  };
  const line = (name: string, pts: Vector3[], hex: string, width: number, extra: Record<string, unknown> = {}) => {
    const mesh = CreateGreasedLine(
      name,
      { points: [pts.flatMap((p) => [p.x, p.y, p.z])] },
      { width, color: color(hex), materialType: GreasedLineMeshMaterialType.MATERIAL_TYPE_SIMPLE, ...extra },
      scene,
    ) as unknown as Mesh;
    mesh.renderingGroupId = 2;
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.material!.backFaceCulling = false;
    return { mesh, mat: mesh.material as unknown as IGreasedLineMaterial };
  };

  const routes = legs.map((leg, i) => {
    const idx = leg.draw.filter((k) => model.pts[k]);
    const top = idx.map((k) => bv(model.pts[k]!));
    const transition = leg.kind === 'transition';
    const shadow = line(`shadow${i}`, top.map((p) => new Vector3(p.x, 0.6, p.z)), mixHex(pal.ground, '#000000', 0.42), 6);
    const casing = transition ? null : line(`casing${i}`, top.map((p) => new Vector3(p.x, p.y - 1.6, p.z)), mixHex(leg.color, '#000000', 0.62), 13);
    const main = line(`route${i}`, top, leg.color, transition ? 4 : 7.5);
    glowing(main.mesh);
    const curtainPos: number[] = [];
    const curtainUv: number[] = [];
    const curtainIdx: number[] = [];
    top.forEach((p, k) => {
      curtainPos.push(p.x, 0, p.z, p.x, p.y, p.z);
      curtainUv.push(0, 0, 0, 1);
      if (k) curtainIdx.push(2 * k - 2, 2 * k - 1, 2 * k, 2 * k, 2 * k - 1, 2 * k + 1);
    });
    const curtain = raw(`curtain${i}`, curtainPos, curtainIdx, curtainUv);
    const cm = shader(`layer`, ['position', 'uv'], ['viewProjection', 'world', 'uColor', 'uA', 'uB']);
    cm.setVector4('uColor', vec4(leg.color, 0.6));
    cm.setVector4('uA', new Vector4(0, 0, 0, 1));
    cm.setVector4('uB', Vector4.Zero());
    curtain.material = cm;
    // A submesh whose index count is trimmed no longer borrows the mesh's bounds, so give it its own.
    curtain.subMeshes[0].setBoundingInfo(curtain.getBoundingInfo());
    // Share of the leg's drawn length at each vertex, so the curtain keeps pace with the line.
    const cum = [0];
    for (let k = 1; k < top.length; k++) cum.push(cum[k - 1] + Vector3.Distance(top[k - 1], top[k]));
    return { leg, top, cum, main, shadow, casing, curtain };
  });

  const unlit = (hex: string) => {
    const m = new StandardMaterial(`m${hex}`, scene);
    m.disableLighting = true;
    m.emissiveColor = color(hex);
    return m;
  };
  const head = CreateSphere('head', { diameter: 17, segments: 16 }, scene);
  head.renderingGroupId = 2;
  head.material = unlit('#ffffff');
  glow.addIncludedOnlyMesh(head);

  // Rings that spread from the drawing head, so the short swim is easy to find on a 40 km race.
  const circle = Array.from({ length: 65 }, (_, k) => new Vector3(Math.cos((k / 64) * Math.PI * 2), 0, Math.sin((k / 64) * Math.PI * 2)));
  const rings = [0, 1].map((i) => {
    const ring = line(`ring${i}`, circle, '#ffffff', 4);
    glowing(ring.mesh);
    return ring;
  });

  // ---- transition markers: a pole and a flag that flies downwind ----
  const FLAG_N = 14;
  const markers = [
    { at: legs[1]?.first, hex: '#ffffff' },
    { at: legs[3]?.first, hex: '#ffffff' },
    { at: 0, hex: '#3fe0ff' },
    { at: model.pts.length - 1, hex: '#ff5c86' },
  ]
    .filter((m) => m.at !== undefined && model.pts[m.at!])
    .map((m, i) => {
      const p = bv(model.pts[m.at!]!);
      const height = 58;
      const pole = line(`pole${i}`, [new Vector3(p.x, 0, p.z), new Vector3(p.x, p.y + height, p.z)], '#dfe9f2', 2.2);
      const dot = CreateSphere(`dot${i}`, { diameter: 13, segments: 12 }, scene);
      dot.position.copyFrom(p);
      dot.renderingGroupId = 2;
      dot.material = unlit(m.hex);
      const uvs: number[] = [];
      const indices: number[] = [];
      for (let k = 0; k <= FLAG_N; k++) {
        uvs.push(k / FLAG_N, 0, k / FLAG_N, 1);
        if (k < FLAG_N) indices.push(2 * k, 2 * k + 1, 2 * k + 2, 2 * k + 2, 2 * k + 1, 2 * k + 3);
      }
      const positions = new Float32Array((FLAG_N + 1) * 6);
      const flag = raw(`flag${i}`, Array.from(positions), indices, uvs);
      const fm = shader('layer', ['position', 'uv'], ['viewProjection', 'world', 'uColor', 'uA', 'uB'], [], false);
      fm.setVector4('uColor', vec4(m.hex, 1));
      fm.setVector4('uB', Vector4.Zero());
      flag.material = fm;
      return { top: new Vector3(p.x, p.y + height, p.z), at: m.at!, positions, flag, fm, pole, dot };
    });

  // ---- cloud and fog layers ----
  type Layer = { height: number; alpha: number; scale: number; cover: number; hex: string; speed: number; hollow: number };
  const layers: Layer[] = [];
  if (pal.cover > 0.2) {
    layers.push({ height: 330, alpha: 0.13 + pal.cover * 0.32, scale: 0.0042, cover: pal.cover * 0.72, hex: pal.cloud, speed: windSpeed * 0.7, hollow: 1 });
    if (pal.cover > 0.45) layers.push({ height: 420, alpha: pal.cover * 0.34, scale: 0.0026, cover: pal.cover * 0.68, hex: pal.cloud, speed: windSpeed * 0.5, hollow: 0.92 });
  }
  if (pal.fog > 0) {
    for (const [height, alpha, scale] of [[9, 0.66, 0.0052], [34, 0.46, 0.0037], [76, 0.24, 0.003]]) {
      layers.push({ height, alpha: alpha * pal.fog, scale, cover: 0.66, hex: pal.cloud, speed: windSpeed * 0.32, hollow: 0 });
    }
  }
  const layerMats = layers.map((l, i) => {
    const S = 1000;
    const mesh = raw(`layer${i}`, [-S, l.height, -S, S, l.height, -S, S, l.height, S, -S, l.height, S], [0, 1, 2, 0, 2, 3], [0, 0, 1, 0, 1, 1, 0, 1]);
    const m = shader('layer', ['position', 'uv'], ['viewProjection', 'world', 'uColor', 'uA', 'uB']);
    m.setVector4('uColor', vec4(l.hex, l.alpha));
    m.setVector4('uB', new Vector4(l.speed, l.scale, l.cover, l.hollow));
    mesh.material = m;
    mesh.alphaIndex = 1 + i;
    return m;
  });

  // ---- particles ----
  const particles = (name: string, mode: number, count: number, segments: number, u: { speed: number; width: number; area: number; length: number; color: string; alpha: number; seed: number; additive?: boolean }) => {
    const rnd = seeded(u.seed);
    const positions: number[] = [];
    const uvs: number[] = [];
    const uvs2: number[] = [];
    const indices: number[] = [];
    let base = 0;
    for (let p = 0; p < count; p++) {
      const s = [rnd(), rnd(), rnd()];
      const extra = [rnd(), rnd()];
      for (let k = 0; k <= segments; k++)
        for (const side of [-1, 1]) {
          positions.push(...s);
          uvs.push(k / segments, side);
          uvs2.push(...extra);
        }
      for (let k = 0; k < segments; k++) {
        const a = base + 2 * k;
        indices.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
      }
      base += 2 * (segments + 1);
    }
    const mesh = raw(name, positions, indices, uvs, uvs2);
    const m = shader('part', ['position', 'uv', 'uv2'], ['viewProjection', 'uA', 'uB', 'uColor']);
    m.setVector4('uB', new Vector4(u.speed, u.width, u.area, u.length));
    m.setVector4('uColor', vec4(u.color, u.alpha));
    if (u.additive) m.alphaMode = 1; // ALPHA_ADD
    mesh.material = m;
    mesh.alphaIndex = 20 + mode;
    return { m, mode };
  };
  const systems = [
    particles('wind', 0, Math.round(260 + cond.wind * 14), 22, {
      speed: windSpeed, width: 3.4, area: 1500, length: 70 + cond.wind * 6, color: pal.wind,
      alpha: cond.sky === 'fog' ? 0.4 : pal.rain ? 0.45 : 0.7, seed: 11, additive: true,
    }),
  ];
  if (pal.rain) systems.push(particles('rain', 1, Math.round(5200 * pal.rain), 1, { speed: windSpeed, width: 2.4, area: 1600, length: 30, color: '#bfe0ff', alpha: 0.55, seed: 23 }));
  if (pal.snow) systems.push(particles('snow', 2, 4200, 1, { speed: windSpeed * 0.45, width: 9, area: 1600, length: 0, color: '#ffffff', alpha: 0.95, seed: 37 }));

  // ---- lightning bolts ----
  const bolts = cond.sky !== 'thunder' ? [] : [0, 1, 2].map((b) => {
    const rnd = seeded(101 + b);
    const from = [(rnd() - 0.5) * 120 + [-170, 130, 30][b], 640, 520];
    const to = [(rnd() - 0.5) * 120 + [-140, 100, 0][b], 0, 300 + rnd() * 200];
    const pts: Vector3[] = [];
    const n = 16;
    for (let k = 0; k <= n; k++) {
      const u = k / n;
      const j = k === 0 || k === n ? 0 : 52;
      pts.push(new Vector3(from[0] + (to[0] - from[0]) * u + (rnd() - 0.5) * j, from[1] * (1 - u), from[2] + (to[2] - from[2]) * u + (rnd() - 0.5) * j));
    }
    const main = line(`bolt${b}`, pts, '#eef0ff', 6);
    glowing(main.mesh);
    const at = 6 + Math.floor(rnd() * 4);
    const fork = [pts[at]];
    for (let k = 1; k < 6; k++) fork.push(pts[at].add(new Vector3(k * (rnd() * 26 + 6) * (b % 2 ? -1 : 1), -k * 34, (rnd() - 0.5) * 50)));
    const side = line(`fork${b}`, fork, '#cdd2ff', 3);
    glowing(side.mesh);
    return [main.mesh, side.mesh];
  });

  const render = (frame: number) => {
    const t = frame / FPS;
    const v = viewFor(frame);
    const { view, proj, position } = cameraMatrices(v, engine.isNDCHalfZRange);
    camera.position.copyFrom(position);
    camera.freezeProjectionMatrix(proj);
    camera._getViewMatrix = () => view;
    camera.getViewMatrix(true);

    const storm = cond.sky === 'thunder' ? lightning(frame) : { flash: 0, bolt: -1 };
    const p0 = project(v, 0, 0, 0);
    const p1 = project(v, wind[0] * 300, wind[1] * 300, 0);
    const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1;
    skyMat.setVector4('uA', new Vector4(t, pal.stars, pal.sun, cond.night ? 1 : 0));
    skyMat.setVector4('uB', new Vector4(pal.cover, storm.flash, (p1[0] - p0[0]) / len, (p1[1] - p0[1]) / len));
    groundMat.setVector4('uA', new Vector4(t, wind[0], wind[1], pal.cover));
    groundMat.setVector4('uB', new Vector4(pal.shadow, pal.rain, pal.snow, storm.flash));
    groundMat.setVector4('uC', new Vector4(progress(frame, 0, 34), windSpeed * 0.8, cond.night ? 1 : 0, 0));
    for (const m of layerMats) m.setVector4('uA', new Vector4(t, wind[0], wind[1], 0));
    for (const s of systems) s.m.setVector4('uA', new Vector4(t, wind[0], wind[1], s.mode));

    let headAt: Vector3 | null = null;
    let headColor = '#ffffff';
    for (const r of routes) {
      const u = progress(frame, r.leg.from, r.leg.to);
      const shown = u > 0;
      for (const mesh of [r.main.mesh, r.shadow.mesh, r.casing?.mesh, r.curtain]) mesh?.setEnabled(shown);
      if (!shown) continue;
      const length = r.cum[r.cum.length - 1];
      let k = 1;
      while (k < r.cum.length - 1 && r.cum[k] < u * length) k++;
      // GreasedLine reveals by share of length, which is exactly how the curtain is cut.
      r.main.mat.visibility = u >= 1 ? 1 : u;
      r.shadow.mat.visibility = u >= 1 ? 1 : u;
      if (r.casing) r.casing.mat.visibility = u >= 1 ? 1 : u;
      const segments = u >= 1 ? r.top.length - 1 : Math.max(0, k - 1);
      r.curtain.setEnabled(segments > 0);
      r.curtain.subMeshes[0].indexCount = 6 * segments;
      if (u < 1) {
        const seg = r.cum[k] - r.cum[k - 1] || 1;
        headAt = Vector3.Lerp(r.top[k - 1], r.top[k], clamp((u * length - r.cum[k - 1]) / seg));
        headColor = r.leg.color;
      }
    }
    head.setEnabled(!!headAt);
    rings.forEach((ring, i) => {
      ring.mesh.setEnabled(!!headAt);
      if (!headAt) return;
      const u = (t * 1.1 + i * 0.5) % 1;
      ring.mesh.position.set(headAt.x, 1.5, headAt.z);
      ring.mesh.scaling.setAll(10 + 90 * u);
      ring.mat.color = Color3.Lerp(color(headColor), color(pal.ground), u);
    });
    if (headAt) {
      head.position.copyFrom(headAt);
      (head.material as StandardMaterial).emissiveColor = Color3.Lerp(color(headColor), Color3.White(), 0.55);
      head.scaling.setAll(1 + 0.18 * Math.sin(t * 12));
    }

    // Flags fly downwind and ripple harder in stronger wind.
    const side = [-wind[1], wind[0]];
    markers.forEach((m, i) => {
      const reached = m.at === 0 ? frame >= 12 : frame >= (legs.find((l) => l.first <= m.at && m.at < l.last)?.from ?? 0) + (m.at === model.pts.length - 1 ? 76 : 0);
      for (const mesh of [m.flag, m.pole.mesh, m.dot]) mesh.setEnabled(reached);
      for (let k = 0; k <= FLAG_N; k++) {
        const u = k / FLAG_N;
        const wave = Math.sin(u * 8.5 - t * (6 + cond.wind * 0.3) + i) * 6 * u;
        const droop = u * u * Math.max(0, 14 - cond.wind) * 1.2;
        const x = m.top.x + wind[0] * u * 44 + side[0] * wave;
        const z = m.top.z + wind[1] * u * 44 + side[1] * wave;
        const half = 13 * (1 - u * 0.55);
        m.positions.set([x, m.top.y - 13 - half - droop, z, x, m.top.y - 13 + half - droop, z], k * 6);
      }
      m.flag.updateVerticesData(VertexBuffer.PositionKind, m.positions);
      m.fm.setVector4('uA', new Vector4(t, wind[0], wind[1], 2));
    });

    bolts.forEach((meshes, b) => meshes.forEach((mesh) => mesh.setEnabled(storm.bolt === b)));

    engine.beginFrame();
    scene.render();
    engine.endFrame();
  };

  return {
    canvas,
    api,
    gpu,
    render,
    async ready() {
      // Compile every material, then draw a frame with everything on screen once.
      await scene.whenReadyAsync();
      for (const f of [46, 200, 300, 0]) render(f);
      await scene.whenReadyAsync();
      await new Promise((r) => setTimeout(r, 60));
    },
    stats: () => ({ meshes: scene.meshes.length, vertices: scene.getTotalVertices() }),
    dispose: () => engine.dispose(),
  };
}
