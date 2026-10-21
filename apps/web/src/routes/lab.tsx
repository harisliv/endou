// Development only: /lab compares every theme and length against the old app (start the legacy dev server on :5173 first).

import { createFileRoute, notFound } from '@tanstack/react-router';
import { useState } from 'react';
import { renderFrame } from '@endou/story/story/Story';
import { allCases, exportCheck, legacyStill, runCase, type Result } from '../lab/compare';
import { labStory } from '../lab/labStory';

if (typeof window !== 'undefined')
  Object.assign(window, { __exportCheck: exportCheck, __lab2: { labStory, renderFrame, legacyStill } });

export const Route = createFileRoute('/lab')({
  ssr: false,
  beforeLoad: () => {
    if (!import.meta.env.DEV) throw notFound();
  },
  validateSearch: (s: Record<string, unknown>) => ({ filter: typeof s.filter === 'string' ? s.filter : '' }),
  component: Lab,
});

function Lab() {
  const { filter } = Route.useSearch();
  const [results, setResults] = useState<Result[]>([]);
  const [running, setRunning] = useState(false);

  const run = async () => {
    setRunning(true);
    setResults([]);
    const cases = allCases().filter((c) => c.label.toLowerCase().includes(filter.toLowerCase()));
    const out: Result[] = [];
    for (const c of cases) {
      const r = await runCase(c, cases.length <= 6);
      console.info(
        `[lab] ${out.length + 1}/${cases.length} ${r.label}: ${r.error ?? (r.diff * 100).toFixed(3) + ' %'}`,
      );
      out.push(r);
      setResults([...out]);
    }
    const failed = out.filter((r) => r.diff > 0.001 || r.error);
    (window as unknown as { __lab: unknown }).__lab = {
      done: true,
      total: out.length,
      failed: failed.map((r) => ({ label: r.label, diff: r.diff, error: r.error })),
      maxDiff: Math.max(...out.map((r) => r.diff)),
    };
    setRunning(false);
  };

  const bad = results.filter((r) => r.diff > 0.001 || r.error);
  return (
    <main className="p-4 font-sans text-sm">
      <h1 className="text-lg font-bold">Story port check</h1>
      <p>
        Renders each case here and in the old app (legacy dev server on :5173) and compares pixels. {results.length}{' '}
        done, {bad.length} differ.
      </p>
      <button type="button" className="rounded border px-3 py-1" disabled={running} onClick={run}>
        {running ? 'Running…' : 'Run'}
      </button>
      <ul className="mt-4 space-y-1">
        {results.map((r) => (
          <li key={r.label} className={r.diff > 0.001 || r.error ? 'text-red-600' : 'text-green-700'}>
            {r.label}: {r.error ?? `${(r.diff * 100).toFixed(3)} % differ`}
            {r.ours && (
              <div className="flex gap-2">
                <img src={r.ours} alt="new" className="w-60" />
                <img src={r.theirs} alt="old" className="w-60" />
              </div>
            )}
          </li>
        ))}
      </ul>
    </main>
  );
}
