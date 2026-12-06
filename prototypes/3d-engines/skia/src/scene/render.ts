// The whole video: `draw(canvas, frame)` is a pure function of the frame, in a 1080×1920 space.
import type { View } from '../../../../../packages/core/src/story/scenes/perspective';
import type { Sky } from '../../../../../packages/core/src/weather';
import { createAir, windOf } from './air';
import { createGround } from './ground';
import { createHud } from './hud';
import { FPS, H, W, createKit, easeOut, ramp, rgb, type Typefaces } from './kit';
import { paletteFor } from './palette';
import { createRoute } from './route';
import { FOG_SKSL, GROUND_SKSL, SKY_SKSL } from './shaders';
import type { Skia, SkCanvas, SkRuntimeEffect } from './sk';
import type { Race } from './types';
import { CARD, type World } from './world';

export type SceneOptions = { sky?: Sky; night?: boolean };

export function createScene(Skia: Skia, faces: Typefaces, race: Race, world: World, options: SceneOptions = {}) {
  const weather = { ...race.weather, sky: options.sky ?? race.weather.sky, night: options.night ?? race.weather.night };
  const pal = paletteFor(weather.sky, weather.night);
  const kit = createKit(Skia, faces);
  const wind = windOf(weather.windFrom, weather.wind);
  const ground = createGround(kit, world, pal);
  const route = createRoute(kit, world, pal);
  const air = createAir(kit, wind, pal, world.model);
  const hud = createHud(kit, world, weather, wind, pal);

  const compile = (sksl: string): SkRuntimeEffect => {
    const effect = Skia.RuntimeEffect.Make(sksl);
    if (!effect) throw new Error('SkSL did not compile');
    return effect;
  };
  const groundFx = compile(GROUND_SKSL);
  const skyFx = compile(SKY_SKSL);
  const fogFx = compile(FOG_SKSL);
  const shaderPaint = Skia.Paint();
  const full = Skia.XYWHRect(0, 0, W, H);

  const camera = (v: View) => [v.cx, v.cy, v.focal, v.dist, Math.cos(v.yaw), Math.sin(v.yaw), Math.cos(v.pitch), Math.sin(v.pitch)];
  const shade = (canvas: SkCanvas, effect: SkRuntimeEffect, uniforms: number[], rect = full) => {
    const shader = effect.makeShader(uniforms);
    shaderPaint.setShader(shader);
    canvas.drawRect(rect, shaderPaint);
    shader.dispose?.();
  };

  const fog = (canvas: SkCanvas, v: View, t: number, density: number, z0: number, z1: number) => {
    const tint = rgb(weather.night ? '#2b3650' : pal.fog > 0.5 ? '#c3ccd1' : '#7f93a6');
    shade(canvas, fogFx, [...camera(v), t, wind.x, wind.y, wind.speed, ...tint, density, z0, z1]);
  };

  function draw(canvas: SkCanvas, frame: number) {
    const t = frame / FPS;
    const v = world.viewAt(frame);
    const flash = air.flash(frame);
    const sunPos = [935, 140];

    shade(canvas, groundFx, [
      ...camera(v), t, wind.x, wind.y, wind.speed,
      ...rgb(pal.ground), ...rgb(pal.groundLit), ...rgb(pal.sun),
      pal.cloud, pal.wet, pal.snow, pal.shine, pal.night, flash,
    ]);
    ground.draw(canvas, v, easeOut(ramp(frame, 0, 26)) * (pal.fog >= 1 ? 0.75 : 1));
    // Screen-x of the wind decides which way the clouds in the sky slide.
    const across = wind.x * Math.cos(v.yaw) - wind.y * Math.sin(v.yaw);
    shade(canvas, skyFx, [
      t, across * wind.speed * 0.45, ...rgb(pal.skyTop), ...rgb(pal.skyLow), ...rgb(pal.sun), ...sunPos,
      pal.cloud, pal.fog, pal.shine, pal.night, flash,
    ], Skia.XYWHRect(0, 0, W, 720));
    air.bolts(canvas, frame);
    ground.labels(canvas, v, easeOut(ramp(frame, 14, 40)), ramp(frame, CARD.from, CARD.to));

    if (pal.fog > 0) fog(canvas, v, t, pal.fog * 0.78, 4, 45);
    air.windRibbons(canvas, v, frame, 'low', 0.75);
    const lifted = route.draw(canvas, v, frame);
    if (pal.fog > 0) fog(canvas, v, t + 40, pal.fog * 0.34, 90, 170);
    // Over the totals the weather calms a little, so the card reads first.
    const calm = 1 - 0.45 * ramp(frame, 336, 380);
    air.windRibbons(canvas, v, frame, 'high', calm);
    air.rain(canvas, v, frame, calm);
    air.snow(canvas, v, frame, calm);

    hud.footer(canvas);
    hud.tags(canvas, v, lifted, frame);
    hud.header(canvas, frame);
    hud.compass(canvas, v, frame);
    hud.ticker(canvas, frame);
    hud.card(canvas, frame);
    hud.mapCredit(canvas);
  }

  return { draw, weather };
}
