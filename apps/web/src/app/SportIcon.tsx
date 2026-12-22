// Sport icons for the activity list and the story bar, one per kind of session. The glyphs live in
// core (sportIcons.ts), shared with the story's indoor ride.

import { legKindOf } from '@endou/core/strava/group';
import type { StravaActivity } from '@endou/core/strava/types';
import { ICON_STROKE, SPORT_OF, sportGlyph, type SportIconName } from '@endou/core/sportIcons';

export type { SportIconName };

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

/** The icon's marks alone, in its sport's colours, or a darker shade of them. */
export function SportMarks({ icon, shaded }: { icon: SportIconName; shaded?: boolean }) {
  const glyph = sportGlyph(icon);
  const w = ICON_STROKE / glyph.scale;
  return (
    <svg viewBox="0 0 256 256" aria-hidden="true" className="size-full" strokeLinecap="round" strokeLinejoin="round">
      <g transform={`translate(${glyph.x} ${glyph.y}) scale(${glyph.scale})`}>
        {glyph.marks.map((m, i) => {
          const color = m.sport ? `var(--${m.sport}, currentColor)` : 'currentColor';
          const paint = shaded ? `color-mix(in srgb, ${color} 42%, #05070b)` : color;
          if (m.kind === 'outline')
            return (
              <path
                key={i}
                d={m.d}
                fill={paint}
                stroke={w > ICON_STROKE ? paint : undefined}
                strokeWidth={w - ICON_STROKE}
              />
            );
          return (
            <path
              key={i}
              d={m.d}
              fill={m.kind === 'solid' ? paint : 'none'}
              stroke={paint}
              strokeWidth={w}
              strokeDasharray={m.dash}
            />
          );
        })}
      </g>
    </svg>
  );
}

/** The CSS colour of an icon's sport. */
export const sportColor = (icon: SportIconName) => {
  const sport = SPORT_OF[icon];
  return sport ? `var(--${sport})` : 'var(--muted-foreground)';
};

/** The sport as a glyph in its colour, drawn as large as the row allows. */
export function SportIcon({ icon, label }: { icon: SportIconName; label: string }) {
  return (
    <span
      className="flex size-11 flex-none items-center justify-center"
      style={{ color: sportColor(icon) }}
      role="img"
      aria-label={label}
      title={label}
    >
      <SportMarks icon={icon} />
    </span>
  );
}
