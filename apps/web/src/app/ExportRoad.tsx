// The night road behind the export screen: the camera flies forward over it while a story renders. The artwork is
// painted once and only transforms and opacity move, so the compositor plays it while the main thread draws the
// video's frames. Lengths are in the scene's own units, 390 to a phone's width (`--u` in styles.css).

import { memo, useEffect, useRef, useState } from 'react';

const sample = <T,>(n: number, at: (t: number) => T) => Array.from({ length: n + 1 }, (_, i) => at(i / n));

// The bends repeat at geometric distances from the horizon, so each stretch of road is an exact copy of its
// neighbour, RATIO times larger. Scaling it by RATIO puts it where its neighbour was: an endless flight.
const RATIO = 3.65;
const CYCLE = 6900;
const STRETCHES = 4;
/** Where the flight starts, in stretches. */
const START = 0.51;
/** The first stretch, measured down from the horizon. */
const FAR = 50;
const NEAR = FAR * RATIO;

/** How far off centre the road is at y, for each unit below the horizon. */
const bend = (y: number) => -0.17 + 0.64 * Math.cos((2 * Math.PI * Math.log(y / 122)) / Math.log(RATIO));

type Point = [x: number, y: number];

/** A line lying on the ground: it widens as it comes nearer. */
function ribbon(points: Point[], width: number) {
  const side = (s: number) => points.map(([x, y]) => `${(x + s * width * y).toFixed(2)},${y.toFixed(2)}`);
  return [...side(-1), ...side(1).reverse()].join(' ');
}

function draw() {
  let seed = 12;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const stars = sample(219, () => ({
    cx: random() * 390,
    cy: random() * 462,
    r: 0.33 + random() ** 4 * 0.87,
    opacity: 0.07 + random() * 0.4,
  }));
  const dots = sample(71, () => ({
    cx: (random() - 0.5) * 580,
    cy: FAR + random() * (NEAR - FAR),
    r: 0.26 + random() * 0.78,
    opacity: 0.09 + random() * 0.32,
  }));
  const road = sample(120, (t): Point => {
    const y = FAR + (NEAR - FAR + 0.15) * t;
    return [bend(y) * y, y];
  });
  // Side roads leave the road along its own direction, then fan out: where they join, which side, how wide.
  const sides = [
    [55, 1, 6],
    [76, -1, 6.8],
    [105, 1, 5.5],
    [141, -1, 5.9],
    [174, 1, 5],
  ].map(([join, side, angle]) =>
    sample(48, (t): Point => {
      const y = join + 105 * t;
      const u = 1 - join / y;
      return [bend(join) * y + (side * angle * y * u * u) / (u + 0.14), y];
    }),
  );
  return { stars, dots, road, sides };
}

/** Memoized: progress never touches it. */
export const ExportRoad = memo(function ExportRoad({ moving }: { moving: boolean }) {
  const camera = useRef<HTMLDivElement>(null);
  const [{ stars, dots, road, sides }] = useState(draw);

  useEffect(() => {
    if (!moving || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const el = camera.current!;
    // Few keyframes, in plain pixels: WebKit works through all of them on the main thread again and again, and
    // hundreds, or `calc()` with `var()`, made the export up to 20% slower.
    const loop = { duration: CYCLE, iterations: Infinity };
    el.querySelectorAll('.export-stretch').forEach((stretch, i) =>
      stretch.animate(
        sample(12, (t) => stretchAt(i, t)),
        loop,
      ),
    );
    // A slow drift from side to side.
    el.animate(
      sample(24, (t) => ({ transform: `skewX(${Math.atan(0.18 * Math.sin(t * 2 * Math.PI))}rad)` })),
      { ...loop, duration: CYCLE * 2 },
    );
    // Lights run up the road to the horizon, twice per stretch.
    const unit = el.querySelector('svg')!.clientWidth / 600;
    el.querySelectorAll('.export-light').forEach((light, i) => {
      const size = [1, 0.72, 0.48][i];
      const delay = -1330 + i * 48;
      light.animate(
        sample(60, (t) => {
          const u = (2 * t) % 1;
          const y = 238 * 0.085 ** u;
          const x = bend(y / RATIO ** (START + t + delay / CYCLE)) * y;
          return {
            transform: `translate(${x * unit}px, ${y * unit}px) scale(${size * (0.15 + y * 0.004)})`,
            opacity: size * Math.min(1, u * 7, (1 - u) * 5),
          };
        }),
        { ...loop, delay },
      );
    });
    // Once the file is ready the camera stops where it is.
    return () => {
      for (const a of el.getAnimations({ subtree: true })) a.pause();
    };
  }, [moving]);

  return (
    <div className="contents" aria-hidden="true">
      <svg className="absolute inset-0 size-full" viewBox="0 0 390 792" preserveAspectRatio="xMidYMin slice">
        {stars.map((s, i) => (
          <circle key={i} {...s} fill="#d2caff" />
        ))}
      </svg>
      <div className="export-ground">
        <div ref={camera} className="export-camera">
          {Array.from({ length: STRETCHES }, (_, i) => (
            <div key={i} className="export-stretch" style={stretchAt(i, 0)}>
              <svg viewBox={`-300 ${FAR} 600 230`}>
                {i === 0 && (
                  <linearGradient id="export-side" gradientUnits="userSpaceOnUse" x1={-300} x2={300}>
                    <stop stopColor="#bdb3ff" stopOpacity={0} />
                    <stop offset=".29" stopColor="#bdb3ff" />
                    <stop offset=".71" stopColor="#bdb3ff" />
                    <stop offset="1" stopColor="#bdb3ff" stopOpacity={0} />
                  </linearGradient>
                )}
                {sides.map((points, j) => (
                  <g key={j} fill="url(#export-side)">
                    <polygon points={ribbon(points, 0.029)} opacity={0.08} />
                    <polygon points={ribbon(points, 0.009)} opacity={0.53} />
                  </g>
                ))}
                {dots.map((d, j) => (
                  <circle key={j} {...d} fill="#ddd8ff" />
                ))}
                {/* The glow is many faint copies of the road, widest first: no filter to run on every frame. */}
                {Array.from({ length: 20 }, (_, j) => 20 - j).map((n) => (
                  <polygon
                    key={n}
                    points={ribbon(road, 0.026 * (1 + 0.1 * n + 0.023 * n * n))}
                    fill="#8849ff"
                    opacity={0.45 * Math.exp(-n * 0.24)}
                  />
                ))}
                <polygon points={ribbon(road, 0.026)} fill="#b48aff" />
                <polygon points={ribbon(road, 0.009)} fill="#f2eaff" opacity={0.92} />
              </svg>
            </div>
          ))}
          {moving && [0, 1, 2].map((i) => <i key={i} className="export-light" />)}
        </div>
      </div>
    </div>
  );
});

/** Stretch i at a point of the loop: it comes out of the horizon as the nearest one leaves the screen. */
function stretchAt(i: number, t: number) {
  const scale = RATIO ** (t + START - i);
  return { transform: `scale(${scale})`, opacity: Math.min(1, Math.max(0, (scale - 0.04) * 5)) };
}
