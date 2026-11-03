// Hairline sport icons for the activity list and the story bar, one per kind of session.
// Source and preview sheet: docs/design/activity-icons (generate.mjs, hairline set).

import { legKindOf } from '@endou/core/strava/group';
import type { StravaActivity } from '@endou/core/strava/types';

type Sport = 'run' | 'bike' | 'swim';

/**
 * A stroked path or circle, or a filled dot; `sport` overrides the icon's colour for multisport rings.
 * `w` draws a solid limb instead of a hairline: a stroke width in view-box units that scales with the icon.
 * `fill` paints the path as a solid shape, such as the runner's shoes.
 */
type Mark = {
  d?: string;
  w?: number;
  fill?: boolean;
  c?: [number, number, number];
  dot?: [number, number, number];
  o?: number;
  dash?: string;
  sport?: Sport;
};

// Road racing bike: chainring clear of both wheels, crank and pedal, drop bars ahead of the front wheel.
// `dy` lifts it onto the trainer.
const roadFrame = (dy: number): Mark[] => {
  const y = (v: number) => +(v + dy).toFixed(2);
  return [
    {
      d:
        `M5.3 ${y(15.5)}L9.7 ${y(8.8)}M5.3 ${y(15.5)}H12L9.3 ${y(7.6)}M9.7 ${y(8.8)}L16.2 ${y(8.2)}M16.5 ${y(9.6)}L12 ${y(15.5)}` +
        `M16.1 ${y(7.9)}L16.6 ${y(9.8)}Q17.5 ${y(13.2)} 18.7 ${y(15.5)}M7.8 ${y(7.5)}H10.8` +
        `M16.1 ${y(7.9)}L19.2 ${y(7.4)}Q21.3 ${y(7.3)} 21.2 ${y(9)}Q21.1 ${y(10.3)} 19.9 ${y(10.1)}`,
    },
    { c: [12, y(15.5), 1.3] },
    { d: `M12 ${y(15.5)}L13.1 ${y(17.6)}M12.4 ${y(17.6)}H13.8` },
  ];
};
const wheel = (x: number, y: number): Mark[] => [{ c: [x, y, 4.3] }];

const GLYPHS = {
  // A solid sprinter, like a sports pictogram, leaning into the stride: knee driven up, back leg
  // pushing off, arms pumping, speed lines trailing. Limbs thin from torso to hands; long slim shoes,
  // the front one level in the air, the back one pointed down at toe-off.
  run: [
    { d: 'M2.8 8.3H7.5M1.6 11.6H7M3.2 14.9H6.2', o: 0.6 },
    { d: 'M14 11.2L16.1 6.9', w: 1.9 },
    { d: 'M13.8 11.6L18.7 11.6M13.8 11.6L11.4 15.8', w: 1.5 },
    { d: 'M18.7 11.6L17.2 16.1M11.4 15.8L7.6 18.8', w: 1.1 },
    { d: 'M16 7.1L18.2 9.4M16 7.1L12.9 7.8', w: 1 },
    { d: 'M18.2 9.4L20.1 7.1M12.9 7.8L11.8 10.5', w: 0.85 },
    { d: 'M16.8 15.9L16.6 16.7L19.1 16.8L19.7 16.6L19 16.1L17.6 15.6ZM7.9 18.3L7.1 18.1L6.9 20.7L7.1 21.2L7.6 20.5L8.2 19.2Z', fill: true },
    { dot: [17.9, 4.2, 1.4] },
  ],
  'track-run': [
    { d: 'M8 6.5H16A5.5 5.5 0 0 1 16 17.5H8A5.5 5.5 0 0 1 8 6.5Z' },
    { d: 'M8 9.5H16A2.5 2.5 0 0 1 16 14.5H8A2.5 2.5 0 0 1 8 9.5Z' },
    { d: 'M8 8H16A4 4 0 0 1 16 16H8A4 4 0 0 1 8 8Z', dash: '0.6 1.6', o: 0.6 },
    { d: 'M14 14.5V17.5' },
  ],
  bike: [...wheel(5.3, 15.5), ...wheel(18.7, 15.5), ...roadFrame(0)],
  // Wheel-off trainer: the rear dropouts clamp onto the trainer's cassette and the chain runs to it.
  'bike-indoor': [
    ...wheel(18.7, 14.5),
    { d: 'M1.6 14.5A3.7 3.7 0 0 1 9 14.5V18.6A1.3 1.3 0 0 1 7.7 19.9H2.9A1.3 1.3 0 0 1 1.6 18.6Z' },
    { c: [5.3, 14.5, 2] },
    { dot: [5.3, 14.5, 0.6] },
    { d: 'M12 13.2L5.3 12.5M12 15.8L5.3 16.5', o: 0.55 },
    ...roadFrame(-1),
  ],
  swim: [
    { c: [14.6, 12.2, 1.5] },
    { d: 'M11.4 14.6L13.6 7.4L18.8 10.8Q20.1 11.2 20.4 12.7M11.4 14.6Q8.5 14.6 5.5 16' },
    { d: 'M2 16q2.5-2 5 0t5 0t5 0t5 0' },
    { d: 'M4.5 19.5q2.5-2 5 0t5 0t5 0', o: 0.5 },
  ],
  // The pool from above, like the track: five lanes.
  'pool-swim': [
    {
      d: 'M4.5 6.5H19.5A1.5 1.5 0 0 1 21 8V16A1.5 1.5 0 0 1 19.5 17.5H4.5A1.5 1.5 0 0 1 3 16V8A1.5 1.5 0 0 1 4.5 6.5Z',
    },
    { d: 'M3 8.7H21M3 10.9H21M3 13.1H21M3 15.3H21', dash: '0.6 1.6', o: 0.6 },
  ],
  duathlon: [
    { c: [9, 12, 5.5], sport: 'run' },
    { c: [15, 12, 5.5], sport: 'bike' },
  ],
  triathlon: [
    { c: [12, 8.6, 5], sport: 'swim' },
    { c: [8.9, 14, 5], sport: 'bike' },
    { c: [15.1, 14, 5], sport: 'run' },
  ],
  other: [{ d: 'M3 12h4l3-7 4 14 3-7h4' }],
} satisfies Record<string, Mark[]>;

export type SportIconName = keyof typeof GLYPHS;

const SPORT_OF: Partial<Record<SportIconName, Sport>> = {
  run: 'run',
  'track-run': 'run',
  bike: 'bike',
  'bike-indoor': 'bike',
  swim: 'swim',
  'pool-swim': 'swim',
};

/**
 * The icon for one activity, or for back-to-back ones joined into a race. Follows the lap views the
 * story opens on: a trainer or GPS-less run gets the track, a ride the trainer, a swim the pool.
 */
export function sportIconOf(list: StravaActivity[]): SportIconName {
  const kinds = list.map((a) => legKindOf(a.sportType));
  if (list.length > 1) return kinds.includes('swim') ? 'triathlon' : 'duathlon';
  const [a] = list;
  const indoor = a.trainer || a.sportType.startsWith('Virtual') || !a.hasGps;
  if (kinds[0] === 'run') return indoor ? 'track-run' : 'run';
  if (kinds[0] === 'bike') return indoor ? 'bike-indoor' : 'bike';
  if (kinds[0] === 'swim') return a.hasGps ? 'swim' : 'pool-swim';
  return 'other';
}

/**
 * The sport as a hairline glyph in its colour, drawn as large as the row allows: at small sizes the
 * detail runs together. The view box trims the glyphs' empty margin; the bike's wheels reach its edge.
 */
export function SportIcon({ icon, label }: { icon: SportIconName; label: string }) {
  const sport = SPORT_OF[icon];
  const paint = (s = sport) => (s ? `var(--${s}, currentColor)` : 'currentColor');
  return (
    <span
      className="flex size-11 flex-none items-center justify-center"
      style={{ color: sport ? `var(--${sport})` : 'var(--muted-foreground)' }}
      role="img"
      aria-label={label}
      title={label}
    >
      <svg
        viewBox="1 1 22 22"
        aria-hidden="true"
        className="size-full overflow-visible"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {(GLYPHS[icon] as Mark[]).map((m, i) => {
          const line = {
            stroke: paint(m.sport),
            strokeWidth: m.w ?? 1.25,
            vectorEffect: m.w ? undefined : 'non-scaling-stroke',
            strokeDasharray: m.dash,
            opacity: m.o,
          } as const;
          if (m.fill) return <path key={i} d={m.d} fill={paint(m.sport)} stroke={paint(m.sport)} strokeWidth={0.3} />;
          if (m.dot)
            return <circle key={i} cx={m.dot[0]} cy={m.dot[1]} r={m.dot[2]} fill={paint(m.sport)} opacity={m.o} />;
          if (m.c) return <circle key={i} cx={m.c[0]} cy={m.c[1]} r={m.c[2]} {...line} />;
          return <path key={i} d={m.d} {...line} />;
        })}
      </svg>
    </span>
  );
}
