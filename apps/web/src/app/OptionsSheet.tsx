// Story options as a bottom sheet over the stage: favorite, view, leg, a run's story, splits, how the route draws, place name,
// trimming, the wireframe's map names, heart rate, weather and the animation effects.

import { HR_ZONE_COLORS } from '@endou/core/hrZones';
import { effectSeconds, LAP_EFFECTS, TOTALS_EFFECTS, type Effect } from '@endou/core/story/effects';
import type { Activity } from '@endou/core/model';
import { NAME_COUNTS, NAME_REACHES, PEAK_MIN_M, type NameReach } from '@endou/core/story/mapNames';
import { splitUnit, type SplitBy } from '@endou/core/splits';
import type { RunStory } from '@endou/core/story/splitRun';
import { VIEW_LABEL, type View } from '@endou/core/story/select';
import { formatClock, formatDistance } from '@endou/core/story/format';
import { SKY_LABEL, weatherText, type Weather } from '@endou/core/weather';
import type { AreaLevel, RouteDraw } from '@endou/engine/story';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { Switch } from '@/components/animate-ui/components/base/switch';
import { Toggle, ToggleGroup } from '@/components/animate-ui/components/base/toggle-group';
import { Drawer, DrawerContent, DrawerTitle } from '@/components/ui/drawer';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { Picked } from './feed';
import { usePremium } from './premium';
import type { Flow } from './StoryWizard';
import type { StoryState } from './useStory';

export function OptionsSheet({
  open,
  onOpenChange,
  picked,
  s,
  onWizard,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  picked: Picked;
  s: StoryState;
  /** Opens the story wizard on its laps or its save step. */
  onWizard: (flow: Flow) => void;
}) {
  const { activity } = s;
  if (!activity) return null;
  const views: View[] = [...(s.legsWithRoutes.length ? (['route'] as const) : []), ...s.lapScenes];

  return (
    <Drawer open={open} onOpenChange={onOpenChange} showSwipeHandle>
      <DrawerContent className="rounded-t-3xl border-x-0 border-t border-b-0 border-white/12 bg-[rgba(10,13,20,0.94)] backdrop-blur-[16px]">
        <div className="flex flex-col gap-4 overflow-y-auto px-5 pt-2 pb-[calc(24px+env(safe-area-inset-bottom))] text-sm">
          <div className="flex items-start justify-between gap-3">
            <DrawerTitle render={<div />} className="min-w-0 flex-1">
              <Summary activity={activity} />
            </DrawerTitle>
            {/* Strava's brand guidelines want the link back spelled out; the list only has room for the icon. */}
            {picked.ids.length > 0 && (
              <span className="flex flex-col items-end gap-0.5 pt-0.5">
                {picked.ids.map((id, i) => (
                  <a
                    key={id}
                    href={`https://www.strava.com/activities/${id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[13px] font-bold whitespace-nowrap text-strava"
                  >
                    View on Strava
                    {picked.ids.length > 1
                      ? ` (${activity.legs.filter((l) => l.kind !== 'transition')[i]?.label.toLowerCase() ?? i + 1})`
                      : ''}
                  </a>
                ))}
              </span>
            )}
          </div>

          {picked.ids.length > 0 && (
            <Row label={s.favorite ? `Favorite: ${s.favorite.name}` : 'Favorite'}>
              {s.favorite && s.favoriteChanged ? (
                <button
                  type="button"
                  className="pill bg-panel"
                  onClick={() => {
                    s.updateFavorite(s.favorite!.id);
                    toast.success(`Updated "${s.favorite!.name}".`);
                  }}
                >
                  Update
                </button>
              ) : s.favorite ? (
                <button type="button" className="pill bg-panel" onClick={() => onWizard('save')}>
                  Save as new
                </button>
              ) : (
                <button type="button" className="pill bg-panel" onClick={() => onWizard('save')}>
                  Save as favorite
                </button>
              )}
            </Row>
          )}
          {picked.ids.length > 0 && activity.laps.length > 1 && (
            <Row label="Workout">
              <button type="button" className="pill bg-panel" onClick={() => onWizard('workout')}>
                {activity.laps.length} laps
              </button>
            </Row>
          )}
          {views.length > 1 && (
            <Row label="View">
              <Choice
                value={s.scene ?? 'route'}
                onChange={(v) => s.setOption('view', v as View)}
                items={views.map((v) => ({ value: v, label: VIEW_LABEL[v] }))}
              />
            </Row>
          )}
          <RouteRows s={s} />
          <MapNameRows s={s} />
          <HeartRateRows s={s} />
          <WeatherRows s={s} />
          <AnimationRows s={s} />
          {s.scene && (
            <p className="text-[13px] text-muted-foreground">
              {activity.laps.length > 1
                ? `${activity.laps.length} laps from your watch.`
                : 'No laps were recorded, so the whole activity is shown as one lap.'}
            </p>
          )}
        </div>
      </DrawerContent>
    </Drawer>
  );
}

/** A run's route offers its stories: the pieces (with 3D and how the route draws) or Split by split. */
export const runStoryFits = (s: StoryState) => s.showRoute && s.routeActivity?.legs[0].kind === 'run';
export const splitBySplitOn = (s: StoryState) => runStoryFits(s) && s.runStory === 'splitBySplit';

/** Pool length, leg, story, splits, 3D, how the route draws, place name and trimming: whichever the story shows. */
export function RouteRows({ s }: { s: StoryState }) {
  const { activity, options, routeActivity } = s;
  if (!activity) return null;
  const pieces = !splitBySplitOn(s);
  const legLabel = (i: number) => activity.legs[i].label.charAt(0) + activity.legs[i].label.slice(1).toLowerCase();
  return (
    <>
      {s.scene === 'pool' && (
        <Row label="Pool length">
          <Choice
            value={String(options.poolLength)}
            onChange={(v) => s.setOption('poolLength', Number(v))}
            items={[
              { value: '25', label: '25 m' },
              { value: '50', label: '50 m' },
              { value: '22.86', label: '25 yd' },
              { value: '33.33', label: '33⅓ m' },
            ]}
          />
        </Row>
      )}
      {s.showRoute && s.legsWithRoutes.length > 1 && (
        <Row label="Leg">
          <Choice
            value={String(options.routeLeg)}
            onChange={(v) => s.setOption('routeLeg', Number(v))}
            items={s.legsWithRoutes.map((i) => ({ value: String(i), label: legLabel(i) }))}
          />
        </Row>
      )}
      {runStoryFits(s) && (
        <Row label="Story">
          <Choice
            value={s.runStory}
            onChange={(v) => s.setRunStory(v as RunStory)}
            items={[
              { value: 'pieces', label: 'Route pieces' },
              { value: 'splitBySplit', label: 'Split by split' },
            ]}
          />
        </Row>
      )}
      {s.showRoute && routeActivity && routeActivity.laps.length > 1 && (
        <Row label="Split by">
          <Choice
            value={options.splitBy}
            onChange={(v) => s.setOption('splitBy', v as SplitBy)}
            items={[
              { value: 'distance', label: splitUnit(routeActivity.legs[0]) === 5000 ? 'Every 5 km' : 'Every km' },
              { value: 'laps', label: `Watch laps (${routeActivity.laps.length})` },
            ]}
          />
        </Row>
      )}
      {s.showRoute && s.theme && pieces && (
        <Row label="3D">
          <Switch
            // The Wireframe themes are always 3D.
            checked={options.threeD || s.theme.layout === 'wire'}
            disabled={s.pickedTheme?.layout === 'wire'}
            onCheckedChange={(v) => s.setOption('threeD', v)}
            aria-label="3D wireframe"
          />
        </Row>
      )}
      {s.showRoute && s.theme && s.theme.layout !== 'map' && pieces && (
        <Row label="Draw route">
          <Choice
            value={options.routeDraw}
            onChange={(v) => s.setOption('routeDraw', v as RouteDraw)}
            items={[
              { value: 'splits', label: options.splitBy === 'laps' ? 'Lap by lap' : 'Piece by piece' },
              { value: 'whole', label: 'Whole, splits below' },
            ]}
          />
        </Row>
      )}
      {s.showRoute && (
        <>
          <Row label="Place name">
            <Choice
              value={options.areaLevel}
              onChange={(v) => s.setOption('areaLevel', v as AreaLevel)}
              items={[
                { value: 'city', label: 'City' },
                { value: 'neighbourhood', label: 'Neighbourhood' },
                { value: 'hidden', label: 'Hidden' },
              ]}
            />
          </Row>
          <Row label="Hide start and end">
            <Choice
              value={String(options.trimMeters)}
              onChange={(v) => s.setOption('trimMeters', Number(v))}
              items={[
                { value: '0', label: 'Off' },
                { value: '200', label: '200 m' },
                { value: '500', label: '500 m' },
                { value: '1000', label: '1 km' },
              ]}
            />
          </Row>
        </>
      )}
    </>
  );
}

/** "3.3 km", "450 m": how far a reach goes on this route. */
function reachText(m: number): string {
  if (m >= 1000) return `${(m / 1000).toFixed(m < 10_000 ? 1 : 0)} km`;
  return `${Math.max(10, Math.round(m / 10) * 10)} m`;
}

/** A ring that grows with the reach, and the screen's outline for no limit. */
function ReachGlyph({ step }: { step: number }) {
  return (
    <svg viewBox="0 0 16 16" className="size-4" aria-hidden="true">
      {step < NAME_REACHES.length - 1 ? (
        <>
          <circle cx="8" cy="8" r={2 + step * 1.8} fill="none" stroke="currentColor" strokeWidth="1.4" />
          <circle cx="8" cy="8" r="1.4" fill="currentColor" />
        </>
      ) : (
        <>
          <rect x="3.5" y="1" width="9" height="14" rx="2" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <circle cx="8" cy="8" r="1.4" fill="currentColor" />
        </>
      )}
    </svg>
  );
}

/** The names on the wireframe's map: how far from the route, how many, and which ones count. */
export function MapNameRows({ s }: { s: StoryState }) {
  if (!s.showRoute || s.theme?.layout !== 'wire' || splitBySplitOn(s)) return null;
  const { mapNames: n } = s;
  const meters = s.reachMeters(n.reach);
  const reach =
    n.count === 0
      ? 'No names on the map.'
      : meters === null
        ? 'Anything the closing card shows.'
        : `Up to ${reachText(meters)} from your route.`;
  return (
    <div className="flex flex-col gap-2 border-t border-white/10 pt-4">
      <div className="flex flex-col gap-2">
        <span id="map-names-reach">Names on the map</span>
        <ToggleGroup
          aria-labelledby="map-names-reach"
          className="w-full rounded-2xl border border-white/12 bg-panel p-[3px] *:flex-1 [&_[data-slot=motion-highlight]]:rounded-[13px]"
          value={[n.reach]}
          disabled={n.count === 0}
          onValueChange={(v: string[]) => v[0] && s.setMapNames({ reach: v[0] as NameReach })}
        >
          {NAME_REACHES.map((r, i) => (
            <Toggle
              key={r.id}
              value={r.id}
              className="h-[50px] w-full flex-col gap-1 rounded-[13px] px-0 text-[12px] font-semibold text-white/70 data-[pressed]:text-background"
            >
              <ReachGlyph step={i} />
              {r.label}
            </Toggle>
          ))}
        </ToggleGroup>
        <small className="text-xs text-muted-foreground" aria-live="polite">
          {reach}
        </small>
      </div>
      <Row label="Most names">
        <Choice
          value={String(n.count)}
          onChange={(v) => s.setMapNames({ count: Number(v) })}
          items={NAME_COUNTS.map((c) => ({ value: String(c), label: c === 0 ? 'None' : `${c} names` }))}
        />
      </Row>
      {n.count > 0 && (
        <>
          <Row label={`Hills under ${PEAK_MIN_M} m`}>
            <Switch
              checked={n.hills}
              onCheckedChange={(v) => s.setMapNames({ hills: v })}
              aria-label={`Name hills under ${PEAK_MIN_M} m`}
            />
          </Row>
          <Row
            label={
              <span className="flex flex-col">
                Names with no Latin spelling
                <small className="text-xs text-muted-foreground">Like Ιλισσός</small>
              </span>
            }
          >
            <Switch
              checked={n.localScript}
              onCheckedChange={(v) => s.setMapNames({ localScript: v })}
              aria-label="Names with no Latin spelling"
            />
          </Row>
          <Row
            label={
              <span className="flex flex-col">
                Names over the route
                <small className="text-xs text-muted-foreground">They can sit on the line</small>
              </span>
            }
          >
            <Switch
              checked={n.overRoute}
              onCheckedChange={(v) => s.setMapNames({ overRoute: v })}
              aria-label="Names over the route"
            />
          </Row>
        </>
      )}
    </div>
  );
}

export function HeartRateRows({ s }: { s: StoryState }) {
  const { options } = s;
  return (
    <>
      <Row label="Show heart rate">
        <Switch
          checked={options.showHr}
          onCheckedChange={(v) => s.setOption('showHr', v)}
          aria-label="Show heart rate"
        />
      </Row>
      {options.showHr && (
        <Row
          label={
            <span className="flex flex-col">
              Max heart rate
              <span className="mt-1 flex gap-[3px]" aria-hidden="true">
                {HR_ZONE_COLORS.map((c) => (
                  <i key={c} className="h-[5px] w-[18px] rounded-[3px]" style={{ background: c }} />
                ))}
              </span>
            </span>
          }
        >
          <Input
            key={s.maxHr}
            className="w-[76px] text-right"
            type="number"
            inputMode="numeric"
            min={100}
            max={240}
            defaultValue={s.maxHr}
            aria-label="Max heart rate for zone colours"
            onBlur={(e) => s.setMaxHr(Number(e.target.value))}
            onKeyDown={(e) => e.key === 'Enter' && s.setMaxHr(Number(e.currentTarget.value))}
          />
        </Row>
      )}
    </>
  );
}

/** "Partly cloudy · 20°C · wind 9 km/h N", for the weather switch. */
function weatherSummary(w: Weather): string {
  const { temp, wind } = weatherText(w);
  return [SKY_LABEL[w.sky], temp, wind === 'CALM' ? 'calm' : wind.replace('WIND', 'wind').replace('KM/H', 'km/h')].join(
    ' · ',
  );
}

/** The weather switch, on stories of an activity recorded outdoors: its route, or laps on a track. */
export function WeatherRows({ s }: { s: StoryState }) {
  const { weather } = s;
  if (!weather.fits) return null;
  const note =
    weather.status === 'loading'
      ? 'Looking it up…'
      : weather.status === 'unavailable'
        ? 'Not available for this activity'
        : weather.reading && weatherSummary(weather.reading);
  return (
    <Row
      label={
        <span className="flex flex-col">
          Show weather
          {note && <small className="text-xs text-muted-foreground">{note}</small>}
        </span>
      }
    >
      <Switch checked={weather.on} onCheckedChange={s.setShowWeather} aria-label="Show weather" />
    </Row>
  );
}

/** One dropdown per story section: how the laps land on the map, and how the totals card builds. */
/** Only the route pieces land one by one (in Split by split too); the map, wireframe, whole route and lap stories
 * draw their own way. */
export const lapsLand = (s: StoryState) =>
  s.story?.kind === 'splitBySplit' ||
  (s.story?.kind === 'pieces' && s.theme?.layout === 'pieces' && s.options.routeDraw === 'splits');

export function AnimationRows({ s }: { s: StoryState }) {
  const premium = usePremium();
  const items = (effects: Effect[]) =>
    effects.map((e) => ({
      value: e.id,
      label: `${e.label} · ${effectSeconds(e)}${premium.isLocked({ kind: 'effect', section: e.section, id: e.id }) ? ' · Premium' : ''}`,
    }));
  return (
    <>
      {lapsLand(s) && (
        <Row label="Laps appear">
          <Choice value={s.effects.laps} onChange={(v) => s.setEffect('laps', v)} items={items(LAP_EFFECTS)} />
        </Row>
      )}
      <Row label="Totals appear">
        <Choice value={s.effects.totals} onChange={(v) => s.setEffect('totals', v)} items={items(TOTALS_EFFECTS)} />
      </Row>
    </>
  );
}

export function Row({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-9 items-center justify-between gap-3">
      <span>{label}</span>
      {children}
    </div>
  );
}

export function Choice({
  value,
  onChange,
  items,
}: {
  value: string;
  onChange: (v: string) => void;
  items: { value: string; label: string }[];
}) {
  return (
    <Select value={value} onValueChange={(v) => v !== null && onChange(v)} items={items}>
      <SelectTrigger className="max-w-[60%] bg-panel">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((i) => (
          <SelectItem key={i.value} value={i.value}>
            {i.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function Summary({ activity }: { activity: Activity }) {
  const d = formatDistance(activity.distance);
  return (
    <div className="flex flex-col font-bold tracking-[0.02em]">
      {activity.legs.length > 1
        ? activity.legs
            .filter((l) => l.kind !== 'transition')
            .map((l) => l.label)
            .join(' → ')
        : activity.legs[0]?.label}
      <small className="text-xs font-normal tracking-normal text-muted-foreground">
        {new Date(activity.startTime).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })} ·{' '}
        {formatClock(activity.moving, true)} · {d.value} {d.unit}
      </small>
    </div>
  );
}
