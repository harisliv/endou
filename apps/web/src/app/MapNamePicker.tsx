// The athlete's own pick of the wireframe's map names: a searchable, tickable list of every name found around
// the activity. Until something is ticked or unticked the map picks for itself, and the ticks show its choice.

import { NAME_KINDS, nameIdText, nameMatches } from '@endou/core/story/mapNames';
import type { MissedName } from '@endou/core/story/wire';
import { wireNameReport } from '@endou/story/story/PiecesStory';
import { useMemo } from 'react';
import {
  Combobox,
  ComboboxCollection,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxGroupLabel,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from '@/components/ui/combobox';
import type { StoryState } from './useStory';

const WHY: Record<MissedName['reason'], string> = {
  'not-found': 'not on this map',
  'off-screen': 'outside the picture',
  'no-room': 'no room beside the other labels',
};

type Group = { label: string; items: string[] };

export function MapNamePicker({ s }: { s: StoryState }) {
  const { story, namePicks: picks } = s;
  const report = useMemo(
    () => (story?.kind === 'pieces' && story.props.theme.layout === 'wire' ? wireNameReport(story.props) : null),
    [story],
  );
  const names = useMemo(() => new Map(report?.choices.map((c) => [c.id, c])), [report]);
  const missed = useMemo(() => new Map(report?.missed.map((m) => [m.id, m])), [report]);
  const groups = useMemo(() => {
    // By kind; the names this video has no room in view for come after all those it does.
    const out: Group[] = [true, false].flatMap((inView) =>
      NAME_KINDS.map((k) => ({
        label: inView ? k.label : `Outside the picture · ${k.label}`,
        items: report?.choices.filter((c) => c.kind === k.id && c.inView === inView).map((c) => c.id) ?? [],
      })),
    );
    // Picks this map doesn't have stay listed, so they can be unticked.
    out.unshift({ label: 'Not on this map', items: picks?.filter((id) => report && !names.has(id)) ?? [] });
    return out.filter((g) => g.items.length);
  }, [report, picks, names]);

  const value = picks ?? report?.shown ?? [];
  const textOf = (id: string) => names.get(id)?.text ?? nameIdText(id);
  const summary = !report
    ? 'Loading the map…'
    : !report.choices.length && !picks
      ? 'No names found here'
      : picks
        ? picks.length
          ? `Your pick: ${picks.map(textOf).join(', ')}`
          : 'Your pick: no names'
        : `Automatic: ${value.length ? value.map(textOf).join(', ') : 'no names'}`;

  return (
    <div className="flex flex-col gap-2">
      <Combobox
        multiple
        items={groups}
        value={value}
        onValueChange={(v: string[]) => s.setNamePicks(v)}
        filter={(id: string, query: string) => nameMatches(textOf(id), query)}
      >
        <ComboboxTrigger aria-label={`Choose names. ${summary}`} disabled={!groups.length}>
          {summary}
        </ComboboxTrigger>
        <ComboboxContent search={`Search ${report?.choices.length ?? 0} names`}>
          <ComboboxEmpty>No name matches.</ComboboxEmpty>
          <ComboboxList className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-1 empty:hidden">
            {(group: Group) => (
              <ComboboxGroup key={group.label} items={group.items}>
                <ComboboxGroupLabel>{group.label}</ComboboxGroupLabel>
                <ComboboxCollection>
                  {(id: string) => {
                    const miss = missed.get(id);
                    return (
                      <ComboboxItem key={id} value={id}>
                        <span className="flex min-w-0 flex-col">
                          <span className="break-words">{textOf(id)}</span>
                          {miss && <small className="text-xs text-amber-300">Can't show: {WHY[miss.reason]}</small>}
                        </span>
                      </ComboboxItem>
                    );
                  }}
                </ComboboxCollection>
              </ComboboxGroup>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      <div aria-live="polite">
        {!!report?.missed.length && (
          <p className="m-0 text-[13px] text-amber-300">
            Not on the video: {report.missed.map((m) => `${m.text} (${WHY[m.reason]})`).join(', ')}.
          </p>
        )}
      </div>
      {picks && (
        <div className="flex items-center justify-between gap-3">
          <small className="text-xs text-muted-foreground">
            Your pick replaces reach, count and filters, for this activity only.
          </small>
          <button type="button" className="pill shrink-0 bg-panel" onClick={() => s.setNamePicks(null)}>
            Use automatic
          </button>
        </div>
      )}
    </div>
  );
}
