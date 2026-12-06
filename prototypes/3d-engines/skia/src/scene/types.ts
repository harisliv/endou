import type { Activity } from '../../../../../packages/core/src/model';
import type { Sketch } from '../../../../../packages/core/src/map/types';
import type { Weather } from '../../../../../packages/core/src/weather';

export type Race = {
  activity: Activity;
  weather: Weather;
  map: { xs: (number | null)[]; ys: (number | null)[]; areaName: string | null; sketch: Sketch };
};
