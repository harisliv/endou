// The workout as a bottom sheet: the watch's laps with a role each (warm-up, main, rest, cool-down), suggested
// from pace and set by the athlete. It opens by itself until the athlete has confirmed a story's laps once.

import type { Activity, Lap, LapRole, LegKind } from '@endou/core/model';
import { formatClock, formatDistance, formatPace } from '@endou/core/story/format';
import { useEffect, useState } from 'react';
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from '@/components/ui/drawer';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const ROLES: { value: LapRole; label: string }[] = [
  { value: 'warmup', label: 'Warm-up' },
  { value: 'main', label: 'Main' },
  { value: 'rest', label: 'Rest' },
  { value: 'cooldown', label: 'Cool-down' },
];

const ROLE_COLOR: Record<LapRole, string> = {
  warmup: 'bg-white/45',
  main: 'bg-swim',
  rest: 'bg-white/15',
  cooldown: 'bg-white/45',
};

export function WorkoutSheet({
  open,
  onOpenChange,
  activity,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The activity with the roles in use now. */
  activity: Activity;
  onSave: (roles: LapRole[]) => void;
}) {
  const [roles, setRoles] = useState(() => activity.laps.map((l) => l.role));
  // Each opening starts from the roles in use.
  useEffect(() => {
    if (open) setRoles(activity.laps.map((l) => l.role));
  }, [open, activity]);

  // Closing keeps what is shown, so a sheet that was only looked at counts as confirmed too.
  const close = (next: boolean) => {
    if (!next) onSave(roles);
    onOpenChange(next);
  };
  const laps = activity.laps.map((l, i) => ({ ...l, role: roles[i] ?? l.role }));
  const kindOf = (lap: Lap): LegKind =>
    activity.legs.find((l) => l.kind !== 'transition' && lap.start >= l.start - 1 && lap.start < l.end)?.kind ??
    activity.legs[0].kind;
  let n = 0;
  const numbers = laps.map((l) => (l.role === 'main' ? ++n : null));

  return (
    <Drawer open={open} onOpenChange={close} showSwipeHandle>
      <DrawerContent className="rounded-t-3xl border-x-0 border-t border-b-0 border-white/12 bg-[rgba(10,13,20,0.94)] backdrop-blur-[16px]">
        <div className="flex flex-col gap-3 px-5 pt-2 pb-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-0.5">
              <DrawerTitle className="text-base font-bold">Your workout</DrawerTitle>
              <DrawerDescription className="text-[13px] text-muted-foreground">
                {laps.length} laps from your watch. Set what each one was; the story follows it.
              </DrawerDescription>
            </div>
            <button
              type="button"
              className="pill flex-none border-transparent bg-swim text-primary-foreground"
              onClick={() => close(false)}
            >
              Done
            </button>
          </div>
          <Shape laps={laps} />
        </div>

        <ol className="no-scrollbar flex flex-col overflow-y-auto overscroll-contain px-3 pb-[calc(16px+env(safe-area-inset-bottom))]">
          {laps.map((lap, i) => (
            <LapRow
              key={i}
              lap={lap}
              number={numbers[i]}
              kind={kindOf(lap)}
              onChange={(role) => setRoles((r) => r.map((x, j) => (j === i ? role : x)))}
            />
          ))}
        </ol>
      </DrawerContent>
    </Drawer>
  );
}

/** The session at a glance: one bar per lap, as wide as its time and as tall as its pace (or power). */
function Shape({ laps }: { laps: Lap[] }) {
  const watts = laps.every((l) => l.avgWatts !== null);
  const value = (l: Lap) => (watts ? l.avgWatts! : l.avgSpeed);
  const top = Math.max(...laps.map(value)) || 1;
  return (
    <div className="flex h-14 items-end gap-[2px]" aria-hidden="true">
      {laps.map((l, i) => (
        <i
          key={i}
          className={`min-w-[2px] rounded-t-[3px] transition-[height,background-color] duration-300 ${ROLE_COLOR[l.role]}`}
          style={{ flexGrow: Math.max(1, l.end - l.start), height: `${Math.max(8, (value(l) / top) * 100)}%` }}
        />
      ))}
    </div>
  );
}

function LapRow({
  lap,
  number,
  kind,
  onChange,
}: {
  lap: Lap;
  number: number | null;
  kind: LegKind;
  onChange: (role: LapRole) => void;
}) {
  const d = formatDistance(lap.distance);
  const pace = formatPace(kind, lap.avgSpeed);
  const moving = lap.distance >= 1;
  return (
    <li className="flex min-h-14 items-center gap-3 border-b border-white/8 px-2 last:border-b-0">
      <i className={`h-8 w-1 flex-none rounded-full ${ROLE_COLOR[lap.role]}`} aria-hidden="true" />
      <span className="flex min-w-0 flex-1 flex-col">
        <b className="text-sm tabular-nums">
          {number !== null && <span className="mr-1.5 text-swim">{number}</span>}
          {formatClock(lap.end - lap.start)}
          {moving && (
            <span className="font-normal text-soft">
              {' '}
              · {d.value} {d.unit}
            </span>
          )}
        </b>
        <small className="text-xs text-muted-foreground tabular-nums">
          {moving ? `${pace.value} ${pace.unit}` : 'Standing'}
          {lap.avgWatts !== null && ` · ${lap.avgWatts} W`}
          {lap.avgHr !== null && ` · ${lap.avgHr} bpm`}
        </small>
      </span>
      <Select value={lap.role} onValueChange={(v) => v !== null && onChange(v as LapRole)} items={ROLES}>
        <SelectTrigger className="w-[118px] flex-none bg-panel" aria-label="Lap type">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {ROLES.map((r) => (
            <SelectItem key={r.value} value={r.value}>
              {r.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </li>
  );
}
