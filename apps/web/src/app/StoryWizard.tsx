// The story wizard: a bottom sheet that walks the athlete through a new story (laps, view, details, theme, length)
// and offers to keep the look as a favorite for that kind of session. The story plays above it, so every choice
// shows at once. A story with a favorite that fits skips it; the Options sheet and theme picker stay for later edits.

import {
  lookFamily,
  sessionKind,
  suggestName,
  viewsFor,
  type Favorite,
  type SessionKind,
} from '@endou/core/story/favorites';
import { VIEW_LABEL, type View } from '@endou/core/story/select';
import { themeFor } from '@endou/core/story/themes';
import { STORY_LENGTHS, type StoryLength } from '@endou/core/story/timeline';
import { useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from '@/components/ui/drawer';
import { Input } from '@/components/ui/input';
import type { Picked } from './feed';
import { Icon } from './icons';
import { AnimationRows, HeartRateRows, RouteRows, WeatherRows } from './OptionsSheet';
import { ThemePicker } from './ThemeGallery';
import type { StoryState } from './useStory';
import type { Workout } from './useWorkout';
import { labelsOf, WorkoutEditor, type LapLabels } from './WorkoutEditor';

/**
 * Why the wizard opened: a new story to set up, several favorites to pick from, a save, just the laps, or a
 * favorite to edit (the one the story follows).
 */
export type Flow = 'setup' | 'choose' | 'save' | 'workout' | 'edit';

type Step = 'pick' | 'workout' | 'view' | 'details' | 'theme' | 'length' | 'animation' | 'save';

/** What each story length leaves in. */
export const LENGTH_HINT: Record<StoryLength, string> = {
  30: 'everything plays out',
  20: 'splits and laps land one by one',
  15: 'the finished route, then the totals',
  10: 'just the totals',
  5: 'the closing card fading in',
};

const SPORT: Record<SessionKind['sport'], string> = {
  run: 'run',
  bike: 'ride',
  swim: 'swim',
  multisport: 'race',
  other: 'session',
};

/** "an outdoor run with intervals", for the save step. */
const kindLabel = (k: SessionKind) =>
  `${k.indoor ? 'an indoor' : 'an outdoor'} ${SPORT[k.sport]}${k.intervals ? ' with intervals' : ''}`;

export function StoryWizard({
  flow,
  open,
  onOpenChange,
  onFlow,
  picked,
  s,
  workout,
}: {
  flow: Flow;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Moves to another flow, e.g. from picking a favorite on to its laps. */
  onFlow: (flow: Flow) => void;
  picked: Picked;
  s: StoryState;
  workout: Workout;
}) {
  if (!s.activity) return null;
  return (
    <Drawer open={open} onOpenChange={onOpenChange} showSwipeHandle>
      <DrawerContent className="rounded-t-3xl border-x-0 border-t border-b-0 border-white/12 bg-[rgba(10,13,20,0.94)] backdrop-blur-[16px]">
        {/* Each opening starts from its first step. */}
        <Steps
          key={`${picked.key}:${flow}`}
          flow={flow}
          onClose={() => onOpenChange(false)}
          {...{ onFlow, picked, s, workout }}
        />
      </DrawerContent>
    </Drawer>
  );
}

function Steps({
  flow,
  onClose,
  onFlow,
  picked,
  s,
  workout,
}: {
  flow: Flow;
  onClose: () => void;
  onFlow: (flow: Flow) => void;
  picked: Picked;
  s: StoryState;
  workout: Workout;
}) {
  const activity = s.activity!;
  const base = picked.activity;
  const views = viewsFor(base);
  const hasLaps = picked.ids.length > 0 && base.laps.length > 1;
  const editing = flow === 'edit' ? s.favorite : null;
  const steps: Step[] =
    flow === 'choose'
      ? ['pick']
      : flow === 'save'
        ? ['save']
        : flow === 'workout'
          ? ['workout']
          : [
              // A favorite keeps the look, not the laps, so editing one leaves them out.
              ...(hasLaps && !editing ? (['workout'] as const) : []),
              ...(views.length > 1 ? (['view'] as const) : []),
              ...(s.showRoute || s.scene === 'pool' ? (['details'] as const) : []),
              ...(s.theme ? (['theme'] as const) : []),
              'length' as const,
              'animation' as const,
              'save' as const,
            ];
  const [current, setCurrent] = useState<Step>(steps[0]);
  // The view decides which steps follow, so a step can come and go; stay on the nearest one.
  const at = Math.max(0, steps.indexOf(current));
  const step = steps[at];

  // The laps as edited here; they reach the story when the step is left, and the sheet only looked at counts as confirmed.
  const [labels, setLabels] = useState<LapLabels>(() => labelsOf(activity));
  const leave = () => {
    if (step === 'workout') workout.save(labels);
  };
  const close = () => {
    leave();
    onClose();
  };
  const go = (d: number) => {
    leave();
    if (at + d >= steps.length) onClose();
    else setCurrent(steps[at + d]);
  };

  const kind = sessionKind(base);
  // The suggested name follows the view until the athlete types their own; an edited favorite starts from its own.
  const [typed, setTyped] = useState<string | null>(null);
  const name = typed ?? editing?.name ?? suggestName(kind, s.scene ?? 'route');
  // A favorite brings the look, not the laps: those still need confirming once per story.
  const done = () => {
    if (hasLaps && workout.labels === null) onFlow('workout');
    else onClose();
  };
  const save = () => {
    const n = name.trim() || editing?.name || suggestName(kind, s.scene ?? 'route');
    if (editing) {
      s.updateFavorite(editing.id, n);
      toast.success(`Updated "${n}".`);
      done();
      return;
    }
    s.saveFavorite(n);
    toast.success(`Saved "${n}" for every ${kindLabel(kind).replace(/^an? /, '')}.`);
    onClose();
  };

  const pick = (f: Favorite) => {
    s.applyFavorite(f);
    done();
  };
  const edit = (f: Favorite) => {
    s.applyFavorite(f);
    onFlow('edit');
  };

  const head: Record<Step, { title: string; text: ReactNode }> = {
    pick: {
      title: 'Pick a favorite',
      text:
        s.matches.length > 1
          ? `More than one of your favorites fits this ${SPORT[kind.sport]}.`
          : `Keep your favorite for this ${SPORT[kind.sport]}, or set the story up from scratch.`,
    },
    workout: {
      title: 'Your workout',
      text: `${activity.laps.length} laps from your watch. Set what each one was; the story follows it.`,
    },
    view: { title: 'Where was it?', text: 'Pick how the story shows the session.' },
    details: { title: 'Details', text: 'What the story shows, and what it keeps private.' },
    theme: { title: 'Theme', text: 'Flip through with the arrows, or open them all.' },
    length: { title: 'Length', text: 'Shorter stories leave beats out rather than play faster.' },
    animation: { title: 'Animation', text: 'How the laps land on the map, and how the totals come in.' },
    save: editing
      ? { title: 'Save your favorite', text: `Every ${kindLabel(kind).replace(/^an? /, '')} opens with this look now.` }
      : {
          title: s.favorite && flow === 'save' ? 'Save as a new favorite' : 'Save as a favorite?',
          text: `Whenever you pick ${kindLabel(kind)}, its story opens with this look by itself.`,
        },
  };

  return (
    <>
      <div className="flex items-start justify-between gap-3 px-5 pt-2 pb-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          {steps.length > 1 && (
            <span className="text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
              Step {at + 1} of {steps.length}
            </span>
          )}
          <DrawerTitle className="text-base font-bold">{head[step].title}</DrawerTitle>
          <DrawerDescription className="text-[13px] text-muted-foreground">{head[step].text}</DrawerDescription>
        </div>
        <button type="button" className="pill w-9 flex-none p-0" aria-label="Close" onClick={close}>
          <Icon name="close" />
        </button>
      </div>

      <div className="no-scrollbar flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-5 pb-4 text-sm">
        {step === 'pick' && (
          <>
            <ul className="flex flex-col gap-2">
              {s.matches.map((f) => (
                <li key={f.id} className="flex items-center gap-2">
                  <button
                    type="button"
                    className={`flex min-w-0 flex-1 items-center gap-3 rounded-2xl border bg-panel px-4 py-3 text-left ${s.favorite?.id === f.id ? 'border-swim' : 'border-white/10'}`}
                    onClick={() => pick(f)}
                  >
                    <Icon name="star" className="size-4 flex-none text-swim" />
                    <span className="flex min-w-0 flex-col">
                      <b className="truncate">{f.name}</b>
                      <small className="truncate text-xs text-muted-foreground">{describe(f, s)}</small>
                    </span>
                  </button>
                  <button
                    type="button"
                    className="pill w-9 flex-none p-0"
                    aria-label={`Edit favorite ${f.name}`}
                    onClick={() => edit(f)}
                  >
                    <Icon name="pencil" />
                  </button>
                  <button
                    type="button"
                    className="pill w-9 flex-none p-0"
                    aria-label={`Delete favorite ${f.name}`}
                    onClick={() => s.removeFavorite(f.id)}
                  >
                    <Icon name="trash" />
                  </button>
                </li>
              ))}
            </ul>
            <button type="button" className="pill self-start bg-panel" onClick={() => onFlow('setup')}>
              Set up from scratch
            </button>
          </>
        )}

        {step === 'workout' && (
          <WorkoutEditor activity={activity} labels={labels} onChange={(update) => setLabels(update)} />
        )}

        {step === 'view' && (
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="View">
            {views.map((v) => (
              <ViewCard key={v} view={v} selected={(s.scene ?? 'route') === v} onPick={() => s.setOption('view', v)} />
            ))}
          </div>
        )}

        {step === 'details' && (
          <div className="flex flex-col gap-4">
            <RouteRows s={s} />
          </div>
        )}

        {step === 'theme' && s.theme && s.family && (
          <div className="flex">
            <ThemePicker family={s.family} theme={s.theme} onChange={s.setTheme} disabled={false} />
          </div>
        )}

        {step === 'length' && s.story && (
          <>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Story length">
              {STORY_LENGTHS.map((l) => (
                <button
                  key={l}
                  type="button"
                  role="radio"
                  aria-checked={s.story!.props.length === l}
                  className="pill min-w-[56px] bg-panel tabular-nums aria-checked:bg-white/90 aria-checked:text-background"
                  onClick={() => s.setLength(l)}
                >
                  {l}s
                </button>
              ))}
            </div>
            <p className="m-0 text-[13px] text-muted-foreground">
              {s.story.props.length} seconds: {LENGTH_HINT[s.story.props.length]}.
            </p>
            <HeartRateRows s={s} />
            <WeatherRows s={s} />
          </>
        )}

        {step === 'animation' && s.story && (
          <>
            <AnimationRows s={s} />
            {s.story.props.length <= 15 && (
              <p className="m-0 text-[13px] text-muted-foreground">
                {s.story.props.length} s stories start with the laps already in place; pick 20 s or 30 s to see them
                land.
              </p>
            )}
          </>
        )}

        {step === 'save' && (
          <label className="flex flex-col gap-1.5">
            <span className="text-[13px] text-muted-foreground">Name</span>
            <Input
              value={name}
              maxLength={40}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && save()}
            />
          </label>
        )}
      </div>

      {step !== 'pick' && (
        <div className="flex items-center gap-2 border-t border-white/8 px-5 pt-3 pb-[calc(16px+env(safe-area-inset-bottom))]">
          {at > 0 && (
            <button type="button" className="pill bg-panel" onClick={() => go(-1)}>
              Back
            </button>
          )}
          {step === 'save' ? (
            <>
              <button type="button" className="pill ml-auto bg-panel" onClick={close}>
                Not now
              </button>
              <button type="button" className="pill border-transparent bg-swim text-primary-foreground" onClick={save}>
                {editing ? 'Save changes' : 'Save favorite'}
              </button>
            </>
          ) : (
            <button
              type="button"
              className="pill ml-auto border-transparent bg-swim text-primary-foreground"
              onClick={() => go(1)}
            >
              {at === steps.length - 1 ? 'Done' : 'Next'}
            </button>
          )}
        </div>
      )}
    </>
  );
}

/** "Laps on a track · Chalk · 20 s", under a favorite's name. */
function describe(f: Favorite, s: StoryState) {
  const leg = s.options.routeLeg ?? s.legsWithRoutes[0] ?? null;
  const family = lookFamily(f.look.view, leg !== null && s.activity ? s.activity.legs[leg].kind : null);
  const theme = family ? themeFor(family, f.look.theme).name : null;
  return [VIEW_LABEL[f.look.view], theme, `${f.look.length} s`].filter(Boolean).join(' · ');
}

function ViewCard({ view, selected, onPick }: { view: View; selected: boolean; onPick: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      className="flex min-h-16 flex-col items-start justify-center gap-0.5 rounded-2xl border border-white/10 bg-panel px-4 py-3 text-left font-semibold aria-checked:border-swim aria-checked:bg-swim/15"
      onClick={onPick}
    >
      {VIEW_LABEL[view]}
      <small className="text-xs font-normal text-muted-foreground">{VIEW_HINT[view]}</small>
    </button>
  );
}

const VIEW_HINT: Record<View, string> = {
  route: 'The route you covered',
  track: 'Laps round a 400 m track',
  treadmill: 'On the belt, lap by lap',
  pool: 'Lengths in the pool',
  indoor: 'On the trainer',
};
