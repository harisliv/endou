// The Progress page: a period and one sport, as a single image with one slot per activity, for an Instagram story.

import { MAX_SLOTS, PROGRESS_SPORTS, periodLabel, type PeriodUnit } from '@endou/core/story/progress';
import { canShareFile, downloadFile, shareFile } from '@endou/story/export/exportVideo';
import { exportProgress, loadProgressFont, ProgressPreview } from '@endou/story/story/Progress';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Toggle, ToggleGroup } from '@/components/animate-ui/components/base/toggle-group';
import { ExportScreen, SHEET_SAVES, type ExportScreenState } from './ExportScreen';
import { Icon } from './icons';
import { SportMarks } from './SportIcon';
import type { ProgressState } from './useProgress';

const UNITS: { id: PeriodUnit; label: string }[] = [
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
  { id: 'quarter', label: '3 months' },
  { id: 'dates', label: 'Dates' },
];

const round = 'flex h-11 flex-none items-center justify-center rounded-full bg-white/10 text-white disabled:opacity-35';

export function ProgressScreen({ p, onBack }: { p: ProgressState; onBack: () => void }) {
  const [exporting, setExporting] = useState<ExportScreenState | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const ref = useRef<HTMLElement>(null);

  // The button that opened the page is gone.
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    loadProgressFont().catch(() => {});
    return () => abortRef.current?.abort();
  }, []);
  useEffect(() => setExportError(null), [p.layout, p.style]);

  const sport = PROGRESS_SPORTS.find((s) => s.id === p.sport)!;
  const label = periodLabel(p.period);

  const onExport = async () => {
    if (!p.layout) return;
    const ac = new AbortController();
    abortRef.current = ac;
    setExportError(null);
    setExporting({ kind: 'rendering', format: 'image', percent: 0 });
    try {
      const name = `endou-${sport.plural}-${p.period.from}-${p.period.to}`;
      const file = await exportProgress({ layout: p.layout, style: p.style }, name, ac.signal);
      if (ac.signal.aborted) return;
      // Sharing needs a fresh tap, so phones get a Share button instead of sharing here.
      if (canShareFile(file)) setExporting({ kind: 'ready', file });
      else {
        downloadFile(file);
        setExporting({ kind: 'done', message: `Saved ${Math.round(file.size / 1e3)} KB PNG.` });
      }
    } catch (e) {
      // Cancel has already put the page back, and another export may be running by now.
      if (ac.signal.aborted) return;
      setExporting(null);
      setExportError(e instanceof Error ? e.message : String(e));
    }
  };

  const onShare = async (file: File) => {
    const how = await shareFile(file);
    if (how === 'cancelled') return;
    if (how === 'failed' && SHEET_SAVES) return void toast.error('Sharing didn’t open. Try again.');
    if (how === 'failed') downloadFile(file);
    setExporting({
      kind: 'done',
      message: how === 'shared' ? 'Shared.' : "Sharing isn't available here, so the PNG was saved instead.",
    });
  };

  if (exporting)
    return (
      <ExportScreen
        state={exporting}
        onCancel={() => {
          abortRef.current?.abort();
          setExporting(null);
        }}
        onShare={onShare}
        onClose={() => setExporting(null)}
        onHome={onBack}
        previous={null}
        error={null}
        back="Back to Progress"
      />
    );

  return (
    <section
      ref={ref}
      tabIndex={-1}
      aria-label="Progress"
      className="absolute inset-0 flex flex-col bg-background outline-none"
    >
      <header className="flex flex-none items-center justify-between px-3 pt-[calc(12px+env(safe-area-inset-top))] pb-3">
        <button type="button" className={`${round} w-11`} aria-label="Back to activities" onClick={onBack}>
          <Icon name="prev" />
        </button>
        <h1 className="m-0 text-[17px] font-bold">Progress</h1>
        <button
          type="button"
          className={`${round} px-4 text-[15px] font-semibold`}
          aria-label={`Style ${p.style.name}. Change style`}
          onClick={p.nextStyle}
        >
          Style
        </button>
      </header>

      <div className="@container-[size] flex min-h-0 flex-1 items-center justify-center">
        <div
          className="relative aspect-[1080/1920] w-[min(100cqw,100cqh*9/16)] overflow-hidden rounded-[14px] bg-panel"
          role={p.layout ? 'img' : undefined}
          aria-label={
            p.layout
              ? `${sport.label} activities, ${label}: one slot each with its date, drawing and distance`
              : undefined
          }
        >
          {p.layout && <ProgressPreview layout={p.layout} style={p.style} />}
        </div>
        {!p.layout && (
          <div
            role="status"
            className="absolute flex max-w-60 flex-col items-center gap-3 text-center text-sm text-soft"
          >
            {p.error ? (
              <>
                <span>{p.error}</span>
                <button type="button" className={`${round} px-4 font-semibold`} onClick={p.retry}>
                  Try again
                </button>
              </>
            ) : p.count === null ? (
              <span
                className="size-7 animate-spin rounded-full border-[3px] border-line border-t-swim"
                aria-label="Loading"
              />
            ) : p.count > MAX_SLOTS ? (
              `Too many ${sport.plural} for one image. Pick a shorter period.`
            ) : (
              `No ${sport.plural} in this period.`
            )}
          </div>
        )}
      </div>

      <div className="mt-3 flex flex-none flex-col gap-3.5 rounded-t-3xl bg-panel px-4 pt-3.5 pb-[calc(16px+env(safe-area-inset-bottom))]">
        <ToggleGroup
          aria-label="Period"
          className="w-full rounded-[14px] bg-background p-[3px] *:flex-1 [&_[data-slot=motion-highlight]]:rounded-xl"
          value={[p.unit]}
          onValueChange={(v: string[]) => v[0] && p.setUnit(v[0] as PeriodUnit)}
        >
          {UNITS.map((u) => (
            <Toggle
              key={u.id}
              value={u.id}
              className="h-10 w-full rounded-xl px-0 text-[15px] font-semibold text-white/75 data-[pressed]:text-background"
            >
              {u.label}
            </Toggle>
          ))}
        </ToggleGroup>

        {p.unit === 'dates' ? (
          <div className="flex h-11 items-center gap-2">
            <DateField label="From" value={p.period.from} max={p.today} onChange={(d) => p.moveDate('from', d)} />
            <span className="text-soft" aria-hidden="true">
              –
            </span>
            <DateField label="To" value={p.period.to} max={p.today} onChange={(d) => p.moveDate('to', d)} />
          </div>
        ) : (
          <div className="flex h-11 items-center justify-between">
            <button type="button" className={`${round} w-11`} aria-label="Earlier" onClick={() => p.step(-1)}>
              <Icon name="prev" />
            </button>
            <span className="text-[17px] font-semibold" aria-live="polite">
              {label}
            </span>
            <button
              type="button"
              className={`${round} w-11`}
              aria-label="Later"
              disabled={!p.canGoForward}
              onClick={() => p.step(1)}
            >
              <Icon name="next" />
            </button>
          </div>
        )}

        <fieldset className="m-0 flex gap-2 border-0 p-0">
          <legend className="sr-only">Sport</legend>
          {PROGRESS_SPORTS.map((s) => (
            <label
              key={s.id}
              className="flex h-14 min-w-0 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-2xl border-[1.5px] border-white/14 text-[15px] font-semibold text-[#a9b2c1] has-checked:border-(--sport) has-checked:bg-white/8 has-checked:text-(--sport) has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-white"
              style={{ '--sport': `var(--${s.id})` } as React.CSSProperties}
            >
              <input
                type="radio"
                name="progress-sport"
                className="sr-only"
                checked={p.sport === s.id}
                onChange={() => p.setSport(s.id)}
              />
              <span className="size-8 flex-none">
                <SportMarks icon={s.id} />
              </span>
              {s.label}
            </label>
          ))}
        </fieldset>

        <button
          type="button"
          className="h-[50px] rounded-full bg-swim text-base font-bold text-primary-foreground transition-transform active:scale-[0.98] disabled:opacity-40"
          disabled={!p.layout}
          onClick={onExport}
        >
          Export image
        </button>
        {exportError && (
          <p role="alert" className="m-0 text-center text-[13px] text-rose-200">
            Export failed: {exportError}
          </p>
        )}
      </div>
    </section>
  );
}

/** A native date picker. What is typed is kept until it is a real day, as "2" on the way to "2026" is not. */
function DateField({
  label,
  value,
  max,
  onChange,
}: {
  label: string;
  value: string;
  max: string;
  onChange: (day: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <input
      type="date"
      aria-label={label}
      className="h-11 min-w-0 flex-1 appearance-none rounded-xl border-0 bg-background px-3 text-center text-[15px] font-semibold text-white"
      value={draft}
      min="2000-01-01"
      max={max}
      onChange={(e) => {
        const day = e.target.value;
        setDraft(day);
        if (day.length === max.length && day >= '2000-01-01' && day <= max) onChange(day);
      }}
      onBlur={() => setDraft(value)}
    />
  );
}
