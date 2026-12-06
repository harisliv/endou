// The Remotion composition: a three.js canvas for the scene, DOM text on top.
import { ThreeCanvas } from '@remotion/three';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { HEIGHT, WIDTH, type Conditions, type Model } from './data';
import { Overlay } from './Overlay';
import { Scene, type PostFx } from './scene/Scene';

export type StoryProps = { model: Model; cond: Conditions; fx: PostFx };

export function Story({ model, cond, fx }: StoryProps) {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ backgroundColor: '#02060f' }}>
      <ThreeCanvas
        width={WIDTH}
        height={HEIGHT}
        // One canvas pixel per video pixel, in preview and export alike.
        dpr={1}
        flat
        // The web renderer reads the canvas after the GL frame has been handed over, so keep the buffer.
        gl={{ antialias: true, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' }}
      >
        <Scene model={model} cond={cond} frame={frame} fx={fx} />
      </ThreeCanvas>
      <Overlay model={model} cond={cond} frame={frame} />
    </AbsoluteFill>
  );
}
