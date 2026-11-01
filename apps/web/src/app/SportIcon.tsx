// Hairline sport icons for the activity list and the story bar, one per kind of session.
// Source and preview sheet: docs/design/activity-icons (generate.mjs, hairline set).

import { legKindOf } from '@endou/core/strava/group';
import type { StravaActivity } from '@endou/core/strava/types';

type Sport = 'run' | 'bike' | 'swim';

/** A stroked path or circle, or a filled dot; `sport` overrides the icon's colour for multisport rings. */
type Mark = {
  d?: string;
  c?: [number, number, number];
  dot?: [number, number, number];
  o?: number;
  dash?: string;
  sport?: Sport;
};

// Road racing bike: deep rims, chainring, low frame and drop bars. `dy` lifts it onto the trainer.
const roadFrame = (dy: number): Mark[] => {
  const y = (v: number) => +(v + dy).toFixed(2);
  return [
    {
      d:
        `M5.5 ${y(15.5)}L9.3 ${y(8.8)}M5.5 ${y(15.5)}H11.4L9 ${y(7.6)}M9.3 ${y(8.8)}L16.1 ${y(8.2)}M16.4 ${y(9.6)}L11.4 ${y(15.5)}` +
        `M16 ${y(7.9)}L16.5 ${y(9.8)}Q17.4 ${y(13.2)} 18.5 ${y(15.5)}M7.4 ${y(7.4)}H10.4` +
        `M16 ${y(7.9)}L18.4 ${y(7.5)}Q20.3 ${y(7.4)} 20.2 ${y(9.2)}Q20.1 ${y(10.6)} 18.8 ${y(10.4)}`,
    },
    { c: [11.4, y(15.5), 1.3] },
  ];
};
const wheel = (x: number, y: number): Mark[] => [{ c: [x, y, 4.5] }, { c: [x, y, 3.1], o: 0.45 }];

const GLYPHS = {
  run: [
    { c: [15.6, 4.2, 1.6] },
    {
      d: 'M14.2 7L11.2 12.8L14.6 15.2L13.4 20.5M11.2 12.8L8.4 16.4L4.6 16.9M8.2 10.6L10.6 8L14.2 7L16.4 10.4L19.2 9.6',
    },
  ],
  'track-run': [
    { d: 'M8 6.5H16A5.5 5.5 0 0 1 16 17.5H8A5.5 5.5 0 0 1 8 6.5Z' },
    { d: 'M8 9.5H16A2.5 2.5 0 0 1 16 14.5H8A2.5 2.5 0 0 1 8 9.5Z' },
    { d: 'M8 8H16A4 4 0 0 1 16 16H8A4 4 0 0 1 8 8Z', dash: '0.6 1.6', o: 0.6 },
    { d: 'M14 14.5V17.5' },
  ],
  bike: [...wheel(5.5, 15.5), ...wheel(18.5, 15.5), ...roadFrame(0)],
  // Wheel-off trainer: the rear dropouts clamp onto the trainer's cassette and the chain runs to it.
  'bike-indoor': [
    ...wheel(18.5, 14.5),
    { d: 'M3 14.5A2.5 2.5 0 0 1 8 14.5V17.6A1 1 0 0 1 7 18.6H4A1 1 0 0 1 3 17.6Z' },
    { c: [5.5, 14.5, 1.7] },
    { dot: [5.5, 14.5, 0.55] },
    { d: 'M11.4 13.2L5.5 12.8M11.4 15.8L5.5 16.2', o: 0.55 },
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
  const indoor = a.trainer || a.sportType.startsWith('Virtual') || !a.startLatLng;
  if (kinds[0] === 'run') return indoor ? 'track-run' : 'run';
  if (kinds[0] === 'bike') return indoor ? 'bike-indoor' : 'bike';
  if (kinds[0] === 'swim') return a.startLatLng ? 'swim' : 'pool-swim';
  return 'other';
}

/** The sport as a hairline glyph in a tinted circle, the way native fitness apps mark a workout. */
export function SportIcon({ icon, label }: { icon: SportIconName; label: string }) {
  const sport = SPORT_OF[icon];
  const k = sport ? `var(--${sport})` : 'var(--muted-foreground)';
  const paint = (s = sport) => (s ? `var(--${s}, currentColor)` : 'currentColor');
  return (
    <span
      className="flex size-9 flex-none items-center justify-center rounded-full"
      style={{ color: k, background: `color-mix(in srgb, ${k} 22%, transparent)` }}
      role="img"
      aria-label={label}
      title={label}
    >
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="size-5"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {(GLYPHS[icon] as Mark[]).map((m, i) => {
          const line = {
            stroke: paint(m.sport),
            strokeWidth: 1.25,
            vectorEffect: 'non-scaling-stroke',
            strokeDasharray: m.dash,
            opacity: m.o,
          } as const;
          if (m.dot)
            return <circle key={i} cx={m.dot[0]} cy={m.dot[1]} r={m.dot[2]} fill={paint(m.sport)} opacity={m.o} />;
          if (m.c) return <circle key={i} cx={m.c[0]} cy={m.c[1]} r={m.c[2]} {...line} />;
          return <path key={i} d={m.d} {...line} />;
        })}
      </svg>
    </span>
  );
}
