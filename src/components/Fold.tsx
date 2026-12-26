import { useState } from 'react';
import type { ReactNode } from 'react';

/** A closed section with a plain name. What is inside is prepared only when it is opened, then kept. */
export function Fold({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  const [opened, setOpened] = useState(false);
  return <details className="group" onToggle={(event) => { if (event.currentTarget.open) setOpened(true); }}>
    <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 rounded-xl border border-gov-line bg-white px-5 py-4 [&::-webkit-details-marker]:hidden"><span><strong className="block text-base text-gov-ink">{title}</strong><span className="text-sm text-gov-muted">{hint}</span></span>
      <span className="shrink-0 text-sm font-semibold text-gov-green"><span className="group-open:hidden">Open</span><span className="hidden group-open:inline">Close</span></span></summary>
    {opened && <div className="mt-6 space-y-6">{children}</div>}</details>;
}
