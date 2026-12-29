// Layout for the privacy policy and terms: plain readable pages, prerendered at build time.

import type { ReactNode } from 'react';

export function LegalPage({ title, effective, children }: { title: string; effective: string; children: ReactNode }) {
  return (
    <main className="mx-auto max-w-[720px] px-4 pt-[calc(32px+env(safe-area-inset-top))] pb-[calc(64px+env(safe-area-inset-bottom))] text-[15px] leading-[1.65] [&_a]:text-foreground [&_h2]:mt-8 [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-bold [&_li]:text-[#c9d1de] [&_p]:text-[#c9d1de] [&_ul]:list-disc [&_ul]:pl-5">
      <p>
        <a href="/">← endou</a>
      </p>
      <h1 className="mb-1 text-[28px] font-bold">{title}</h1>
      <p className="!text-muted-foreground">Effective {effective}</p>
      {children}
    </main>
  );
}
