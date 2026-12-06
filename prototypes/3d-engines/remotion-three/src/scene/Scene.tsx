// The 3D scene for one frame. The camera is fixed; the route and its weather turn on a turntable.
import { useThree } from '@react-three/fiber';
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing';
import { useEffect, useLayoutEffect, useState } from 'react';
import { useDelayRender, useRemotionEnvironment } from 'remotion';
import * as THREE from 'three';
import { drawHead, FPS, HEIGHT, ramp, WIDTH, yawAt, DURATION, type Conditions, type Model, type View } from '../data';
import { flashAt, paletteFor } from '../palette';
import { Ground } from './Ground';
import { Route } from './Route';
import { Sky } from './Sky';
import { WeatherLayers } from './Weather';

/**
 * Sets the three.js camera to the same pinhole projection the text overlay uses (core's `project`): a fixed
 * place and pitch, with the focal length and centre in story pixels.
 */
function Camera({ view }: { view: View }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera & { manual?: boolean };
  useLayoutEffect(() => {
    camera.manual = true;
    camera.position.set(0, view.dist * Math.sin(view.pitch), view.dist * Math.cos(view.pitch));
    camera.rotation.set(-view.pitch, 0, 0);
    camera.updateMatrixWorld();
    const near = view.dist * 0.08;
    const far = view.dist * 40;
    const k = near / view.focal;
    camera.projectionMatrix.makePerspective(-view.cx * k, (WIDTH - view.cx) * k, view.cy * k, -(HEIGHT - view.cy) * k, near, far);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  });
  return null;
}

/**
 * EffectComposer builds its passes in effects that run after ThreeCanvas's own first `advance()`, so the frame a
 * render mounts on (frame 0 of a video, or any still) comes out black. Hold it and draw it again.
 */
function RedrawWhenPassesExist() {
  const advance = useThree((s) => s.advance);
  const { isRendering } = useRemotionEnvironment();
  const { delayRender, continueRender } = useDelayRender();
  const [handle] = useState(() => (isRendering ? delayRender('post-processing passes') : null));
  useEffect(() => {
    if (handle === null) return;
    const timer = setTimeout(() => {
      advance(performance.now());
      continueRender(handle);
    }, 60);
    return () => clearTimeout(timer);
  }, [advance, continueRender, handle]);
  return null;
}

export type PostFx = 'bloom' | 'none';

export function Scene({ model, cond, frame, fx }: { model: Model; cond: Conditions; frame: number; fx: PostFx }) {
  const view = model.viewAt(frame);
  const time = frame / FPS;
  const palette = paletteFor(cond.sky, cond.night);
  const flash = palette.lightning ? flashAt(frame) : 0;
  return (
    <>
      <Camera view={view} />
      <Sky view={view} endYaw={yawAt(DURATION - 1)} time={time} palette={palette} cond={cond} flash={flash} />
      <group rotation-y={view.yaw}>
        <Ground model={model} view={view} time={time} palette={palette} cond={cond} flash={flash} reveal={ramp(frame, 0, 55) * 2.6} />
        <Route model={model} head={drawHead(frame)} />
        <WeatherLayers model={model} view={view} frame={frame} time={time} palette={palette} cond={cond} flash={flash} />
      </group>
      {fx === 'bloom' && (
        <>
          <EffectComposer multisampling={4}>
            <Bloom mipmapBlur intensity={0.85} luminanceThreshold={1} luminanceSmoothing={0.2} radius={0.72} />
            <Vignette offset={0.25} darkness={0.5} />
          </EffectComposer>
          <RedrawWhenPassesExist />
        </>
      )}
    </>
  );
}
