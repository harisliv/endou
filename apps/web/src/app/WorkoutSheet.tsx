// The workout as a bottom sheet: the watch's laps with a role each (warm-up, main, rest, cool-down), suggested
// from pace and set by the athlete, and the main laps grouped into similar reps (A, B, …) whose averages the
// story shows. It opens by itself until the athlete has confirmed a story's laps once.

import { groupFor, groupLetter, lapGroups, MAX_GROUPS, normalizeGroups, type WorkoutLabels } from '@endou/core/laps';
import type { Activity, Lap, LapRole, LegKind } from '@endou/core/model';
import { formatClock, formatDistance, formatPace, formatReps } from '@endou/core/story/format';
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
  /** The activity with the roles and groups in use now. */
  activity: Activity;
  onSave: (labels: WorkoutLabels) => void;
}) {
  const inUse = () => ({ roles: activity.laps.map((l) => l.role), groups: activity.laps.map((l) => l.group) });
  const [labels, setLabels] = useState(inUse);
  // Each opening starts from the roles and groups in use.
  useEffect(() => {
    if (open) setLabels(inUse());
  }, [open, activity]);

  // Closing keeps what is shown, so a sheet that was only looked at counts as confirmed too.
  const close = (next: boolean) => {
    if (!next) onSave(labels);
    onOpenChange(next);
  };
  const laps = activity.laps.map((l, i) => ({
    ...l,
    role: labels.roles[i] ?? l.role,
    group: labels.groups[i] ?? null,
  }));
  const kindOf = (lap: Lap): LegKind =>
    activity.legs.find((l) => l.kind !== 'transition' && lap.start >= l.start - 1 && lap.start < l.end)?.kind ??
    activity.legs[0].kind;
  let n = 0;
  const numbers = laps.map((l) => (l.role === 'main' ? ++n : null));
  const groups = lapGroups({ ...activity, laps });
  // One letter past the last group starts a new one.
  const letters = Array.from({ length: Math.min(MAX_GROUPS, groups.length + 1) }, (_, g) => g);

  // A lap that becomes main joins the closest similar group; one that stops being main leaves its group.
  const setRole = (i: number, role: LapRole) =>
    setLabels(({ roles, groups }) => {
      const nextRoles = roles.map((r, j) => (j === i ? role : r));
      const roled = activity.laps.map((l, j) => ({ ...l, role: nextRoles[j] }));
      const next = groups.map((g, j) => (j !== i ? g : role !== 'main' ? null : (g ?? groupFor(roled, groups, i))));
      return { roles: nextRoles, groups: normalizeGroups(next) };
    });
  const setGroup = (i: number, group: number) =>
    setLabels((l) => ({ ...l, groups: normalizeGroups(l.groups.map((g, j) => (j === i ? group : g))) }));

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
          {groups.length > 0 && (
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] tabular-nums" aria-label="Rep groups">
              {groups.map((g) => {
                const kind = kindOf(laps[g.laps[0]]);
                const pace = formatPace(kind, g.speed);
                return (
                  <li key={g.group}>
                    <b className="mr-1.5 text-swim">{groupLetter(g.group)}</b>
                    {formatReps(kind, g.laps.length, g.distance, g.seconds)}
                    <span className="text-muted-foreground">
                      {' '}
                      · {pace.value}
                      {pace.unit.startsWith('/') ? pace.unit : ` ${pace.unit}`}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <ol className="no-scrollbar flex flex-col overflow-y-auto overscroll-contain px-3 pb-[calc(16px+env(safe-area-inset-bottom))]">
          {laps.map((lap, i) => (
            <LapRow
              key={i}
              lap={lap}
              number={numbers[i]}
              kind={kindOf(lap)}
              letters={letters}
              onRole={(role) => setRole(i, role)}
              onGroup={(group) => setGroup(i, group)}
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
  letters,
  onRole,
  onGroup,
}: {
  lap: Lap;
  number: number | null;
  kind: LegKind;
  /** The groups a main lap can join. */
  letters: number[];
  onRole: (role: LapRole) => void;
  onGroup: (group: number) => void;
}) {
  const groupItems = letters.map((g) => ({ value: String(g), label: groupLetter(g) }));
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
      {lap.role === 'main' && lap.group !== null ? (
        <Select value={String(lap.group)} onValueChange={(v) => v !== null && onGroup(Number(v))} items={groupItems}>
          <SelectTrigger className="w-[60px] flex-none bg-panel font-bold text-swim" aria-label="Rep group">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {groupItems.map((g) => (
              <SelectItem key={g.value} value={g.value}>
                {g.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : (
        <span className="w-[60px] flex-none" aria-hidden="true" />
      )}
      <Select value={lap.role} onValueChange={(v) => v !== null && onRole(v as LapRole)} items={ROLES}>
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
