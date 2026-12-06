// The story's renderer: one three.js scene on WebGPU (WebGL2 where there is none), bloom, then the
// flat layer composited over it on a 2D canvas. `render(frame)` is the only clock, so the preview
// and the export draw the same pictures.

import * as THREE from 'three/webgpu';
import { pass } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { ease, FPS, H, storyView, W, windToward, type Options } from './data';
import { createHud, flashAt, loadFonts } from './hud';
import { paletteFor } from './palette';
import * as air from './scene/air';
import { ground } from './scene/ground';
import { route } from './scene/route';
import { skyNode } from './scene/sky';
import { noiseTexture, sketchTexture } from './scene/textures';
import { u } from './scene/uniforms';

const NEAR = 20;
const FAR = 20000;

export type Story = Awaited<ReturnType<typeof createStory>>;

export async function createStory(target: HTMLCanvasElement, options: Options, forceWebGL = false) {
  await loadFonts();
  const p = paletteFor(options.condition, options.night);

  const gl = document.createElement('canvas');
  const renderer = new THREE.WebGPURenderer({ canvas: gl, antialias: false, forceWebGL, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  await renderer.init();

  const noise = noiseTexture();
  const map = sketchTexture();
  const scene = new THREE.Scene();
  scene.backgroundNode = skyNode(p, noise);

  const race = route(p, { reflections: p.wet > 0 });
  scene.add(ground(p, noise, map), race.group, air.wind(p, options.weather.wind));
  if (p.rain > 0) scene.add(air.rain(p, options.weather.wind, p.rain));
  if (p.snow > 0) scene.add(air.snow(options.weather.wind));
  if (p.fog > 0) scene.add(air.fog(p, noise, p.fog));
  if (p.cloud > 0.5 && p.fog === 0) scene.add(air.puffs(p, noise, (p.cloud - 0.4) * 0.5));

  // The camera is the wireframe's own pinhole model, so labels and geometry agree to the pixel.
  const camera = new THREE.PerspectiveCamera();
  let view = storyView(0);
  camera.updateProjectionMatrix = () => {
    const k = NEAR / view.focal;
    camera.projectionMatrix.makePerspective(-view.cx * k, (W - view.cx) * k, view.cy * k, (view.cy - H) * k, NEAR, FAR, camera.coordinateSystem);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  };
  camera.coordinateSystem = renderer.coordinateSystem;

  const pipeline = new THREE.RenderPipeline(renderer);
  const scenePass = pass(scene, camera, { samples: 4 });
  const color = scenePass.getTextureNode('output');
  pipeline.outputNode = color.add(bloom(color, p.bloom, 0.45, 0.82));

  target.width = W;
  target.height = H;
  const g = target.getContext('2d', { alpha: false })!;
  const hud = createHud(options);
  const [east, north] = windToward(options.weather);
  u.wind.value.set(east, -north);
  u.windSpeed.value = options.weather.wind;

  function render(frame: number) {
    view = storyView(frame);
    const cp = Math.cos(view.pitch);
    const sp = Math.sin(view.pitch);
    camera.position.set(-view.dist * cp * Math.sin(view.yaw), view.dist * sp, view.dist * cp * Math.cos(view.yaw));
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    camera.updateProjectionMatrix();

    u.time.value = frame / FPS;
    u.reveal.value = ease(frame / 45);
    const flash = p.lightning ? flashAt(frame) : 0;
    u.flash.value = flash;
    // The wind as it crosses the screen now, for the clouds overhead.
    const c = Math.cos(view.yaw);
    const s = Math.sin(view.yaw);
    u.windScreen.value.set(east * c - north * s, -(east * s + north * c) * 0.5);

    race.update(frame);
    pipeline.render();
    // Same task as the draw, while the WebGPU canvas still holds the frame.
    g.drawImage(gl, 0, 0, W, H);
    hud.draw(g, frame, flash);
  }

  const backend = renderer.backend as unknown as { isWebGPUBackend?: boolean; device?: GPUDevice; gl?: WebGL2RenderingContext };

  /** What actually draws, so a software renderer can't pass for a GPU. */
  async function gpuName(): Promise<string> {
    if (backend.isWebGPUBackend) {
      const info = backend.device?.adapterInfo ?? (await navigator.gpu.requestAdapter())?.info;
      return `WebGPU: ${[info?.vendor, info?.architecture, info?.device, info?.description].filter(Boolean).join(' ') || 'adapter'}`;
    }
    const ctx = backend.gl!;
    const ext = ctx.getExtension('WEBGL_debug_renderer_info');
    return `WebGL2: ${ctx.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : ctx.RENDERER)}`;
  }

  /** Waits for the GPU to finish what has been asked of it. */
  async function settle() {
    await backend.device?.queue.onSubmittedWorkDone();
  }

  return { render, gpuName, settle, canvas: target, dispose: () => renderer.dispose() };
}
