// When the app itself breaks. An installed app has no reload button, so this has to have one.

export function Crash({ error }: { error: unknown }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-[340px] flex-col items-center justify-center gap-3 px-6 text-center">
      <h1 className="m-0 text-[25px] leading-tight font-bold tracking-[-0.01em]">endou stopped working</h1>
      <p className="m-0 text-soft">Reload to start again from your activities.</p>
      <button
        type="button"
        className="mt-3 h-12 rounded-2xl bg-swim px-7 font-semibold text-primary-foreground"
        onClick={() => location.assign('/')}
      >
        Reload
      </button>
      <p className="m-0 mt-3 text-xs break-words text-muted-foreground">
        {error instanceof Error ? error.message : String(error)}
      </p>
    </main>
  );
}
