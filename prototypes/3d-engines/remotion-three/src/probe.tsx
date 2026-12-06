// What does Remotion's web renderer capture from a ThreeCanvas? Each case is a tiny composition rendered with
// renderFramesOnWeb (one mounted composition, like a video), then read back pixel by pixel.
import { Html, Line, Text } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { Bloom, EffectComposer } from '@react-three/postprocessing';
import { ThreeCanvas } from '@remotion/three';
import { ThreeWebGPUCanvas } from '@remotion/three/webgpu';
import { renderFramesOnWeb } from '@remotion/web-renderer';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { AbsoluteFill, useCurrentFrame, useDelayRender } from 'remotion';
import * as THREE from 'three';

const SIZE = 200;
const FRAMES = [0, 1, 10];

const Canvas = ({ children, pdb = true, alpha = false, style }: { children: ReactNode; pdb?: boolean; alpha?: boolean; style?: CSSProperties }) => (
  <ThreeCanvas width={SIZE} height={SIZE} dpr={1} flat gl={{ preserveDrawingBuffer: pdb, alpha }} style={style}>
    {children}
  </ThreeCanvas>
);
const Fill = ({ color, x = 0, w = 40 }: { color: string; x?: number; w?: number }) => (
  <mesh position={[x, 0, 0]}>
    <planeGeometry args={[w, 40]} />
    <meshBasicMaterial color={color} />
  </mesh>
);
const Green = () => <Fill color="#00ff00" />;
const Red = ({ children }: { children: ReactNode }) => <AbsoluteFill style={{ backgroundColor: '#ff0000' }}>{children}</AbsoluteFill>;
const Black = ({ children }: { children: ReactNode }) => <AbsoluteFill style={{ backgroundColor: '#000000' }}>{children}</AbsoluteFill>;

/** Advances once more after the effect passes exist (the fix the story uses). */
function Redraw() {
  const advance = useThree((s) => s.advance);
  const { delayRender, continueRender } = useDelayRender();
  const [handle] = useState(() => delayRender('passes'));
  useEffect(() => {
    setTimeout(() => (advance(performance.now()), continueRender(handle)), 60);
  }, [advance, continueRender, handle]);
  return null;
}

/** Colour from the R3F clock: what a time-based animation would see during a render. */
function ClockColour() {
  const ref = useRef<THREE.MeshBasicMaterial>(null);
  useFrame((state) => ref.current?.color.setRGB(((state.clock.elapsedTime / 1000) * 7) % 1, 0, 0, THREE.SRGBColorSpace));
  return (
    <mesh>
      <planeGeometry args={[40, 40]} />
      <meshBasicMaterial ref={ref} />
    </mesh>
  );
}

/** Red channel = frame * 20, set the wrong way (useEffect) or the right way (useLayoutEffect). */
function FrameColour({ frame, effect }: { frame: number; effect: typeof useEffect }) {
  const ref = useRef<THREE.MeshBasicMaterial>(null);
  effect(() => {
    ref.current?.color.setRGB((frame * 20) / 255, 0, 0, THREE.SRGBColorSpace);
  }, [frame]);
  return (
    <mesh>
      <planeGeometry args={[40, 40]} />
      <meshBasicMaterial ref={ref} />
    </mesh>
  );
}
const ViaEffect = () => <Canvas><FrameColour frame={useCurrentFrame()} effect={useEffect} /></Canvas>;
const ViaLayoutEffect = () => <Canvas><FrameColour frame={useCurrentFrame()} effect={useLayoutEffect} /></Canvas>;

const css = (style: CSSProperties) => () => (
  <Red>
    <Canvas style={style}><Green /></Canvas>
  </Red>
);

const CASES: Record<string, React.FC> = {
  'webgl, preserveDrawingBuffer false': () => <Canvas pdb={false}><Green /></Canvas>,
  'webgl, preserveDrawingBuffer true': () => <Canvas><Green /></Canvas>,
  'transparent canvas over DOM': () => <Red><Canvas alpha><Fill color="#00ff00" x={-20} /></Canvas></Red>,
  'EffectComposer, as is': () => (
    <Canvas>
      <Green />
      <EffectComposer><Bloom luminanceThreshold={1} /></EffectComposer>
    </Canvas>
  ),
  'EffectComposer + redraw hold': () => (
    <Canvas>
      <Green />
      <EffectComposer><Bloom luminanceThreshold={1} /></EffectComposer>
      <Redraw />
    </Canvas>
  ),
  'drei <Html>': () => (
    <Black>
      <Canvas alpha>
        <Html center>
          <div style={{ width: 120, height: 120, background: '#0000ff' }} />
        </Html>
      </Canvas>
    </Black>
  ),
  'drei <Text> (troika)': () => (
    <Black>
      <Canvas>
        <Text fontSize={2} color="#ffffff">MMMM</Text>
      </Canvas>
    </Black>
  ),
  'drei <Line>': () => (
    <Canvas>
      <Line points={[[-20, 0, 0], [20, 0, 0]]} color="#ffffff" lineWidth={60} />
    </Canvas>
  ),
  'useFrame clock': () => <Canvas><ClockColour /></Canvas>,
  'state set in useEffect': ViaEffect,
  'state set in useLayoutEffect': ViaLayoutEffect,
  'CSS opacity 0.5 on canvas': css({ opacity: 0.5 }),
  'CSS transform scale(0.5)': css({ transform: 'scale(0.5)' }),
  'CSS filter grayscale(1)': css({ filter: 'grayscale(1)' }),
  'CSS mix-blend-mode screen': css({ mixBlendMode: 'screen' }),
  'CSS border-radius 50%': css({ borderRadius: '50%' }),
  'CSS clip-path inset': css({ clipPath: 'inset(25%)' }),
  'ThreeWebGPUCanvas': () => (
    <ThreeWebGPUCanvas width={SIZE} height={SIZE} dpr={1} flat>
      <Green />
    </ThreeWebGPUCanvas>
  ),
};

type Px = [number, number, number];
export type ProbeRow = { case: string; frames: { frame: number; centre: Px; corner: Px; right: Px; lit: number }[]; error: string | null };

async function read(blob: Blob) {
  const bitmap = await createImageBitmap(blob);
  const c = new OffscreenCanvas(bitmap.width, bitmap.height);
  const g = c.getContext('2d')!;
  g.drawImage(bitmap, 0, 0);
  const px = (x: number, y: number) => [...g.getImageData(x, y, 1, 1).data.slice(0, 3)] as Px;
  const all = g.getImageData(0, 0, c.width, c.height).data;
  let lit = 0;
  for (let i = 0; i < all.length; i += 4) if (all[i] > 200 && all[i + 1] > 200 && all[i + 2] > 200) lit++;
  return { centre: px(100, 100), corner: px(8, 8), right: px(170, 100), lit };
}

async function run(name: string): Promise<ProbeRow> {
  const render = renderFramesOnWeb({
    composition: { id: 'probe', component: CASES[name], durationInFrames: 30, fps: 30, width: SIZE, height: SIZE, defaultProps: {} },
    frames: FRAMES,
    licenseKey: 'free-license',
    isProduction: false,
    delayRenderTimeoutInMilliseconds: 15_000,
  });
  try {
    const stills = await Promise.race([render, new Promise<never>((_, no) => setTimeout(() => no(new Error('timed out after 25 s')), 25_000))]);
    const frames = [];
    for (let i = 0; i < stills.length; i++) frames.push({ frame: FRAMES[i], ...(await read(await stills[i].blob({ format: 'png' }))) });
    return { case: name, frames, error: null };
  } catch (e) {
    return { case: name, frames: [], error: String((e as Error)?.message ?? e).slice(0, 300) };
  }
}

declare global {
  interface Window {
    probeCases: string[];
    probe: (name: string) => Promise<ProbeRow>;
  }
}
window.probeCases = Object.keys(CASES);
window.probe = run;
