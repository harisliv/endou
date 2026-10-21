// Heart-rate zones as Garmin draws them: five bands of max heart rate, each with its own colour.

/** Garmin's default zones start at these fractions of max heart rate (zone 1 = 50–60 % and so on). */
const ZONE_FLOORS = [0.5, 0.6, 0.7, 0.8, 0.9];

/** Zone 1 grey, 2 blue, 3 green, 4 orange, 5 red, as in Garmin Connect. */
export const HR_ZONE_COLORS = ['#a3a8ad', '#2b9bd8', '#5cb947', '#f39c26', '#e5352b'] as const;

/** Max heart rate used when the athlete hasn't set one and the activity doesn't go higher. */
export const DEFAULT_MAX_HR = 185;

/** Zone 1–5 for a heart rate; anything under zone 1 counts as zone 1. */
export function hrZone(hr: number, maxHr: number): 1 | 2 | 3 | 4 | 5 {
  const f = hr / Math.max(1, maxHr);
  let zone = 1;
  ZONE_FLOORS.forEach((floor, i) => {
    if (f >= floor) zone = i + 1;
  });
  return zone as 1 | 2 | 3 | 4 | 5;
}

export const hrZoneColor = (hr: number, maxHr: number) => HR_ZONE_COLORS[hrZone(hr, maxHr) - 1];
