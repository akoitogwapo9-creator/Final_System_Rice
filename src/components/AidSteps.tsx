import { useEffect, useRef } from 'react';
import type { PortalTab } from '../types';

const steps: [PortalTab, string][] = [
  ['aid_programs', 'Set up the program'], ['aid_stock', 'Add the stock'], ['aid_priority', 'Choose farmers'],
  ['subsidies', 'Give and record'], ['aid_history', 'Check the history']
];

/** The order of work for assistance, shown above all five pages. */
export function AidSteps({ tab, onOpen }: { tab: PortalTab; onOpen: (tab: PortalTab) => void }) {
  const bar = useRef<HTMLElement>(null);
  // On a phone the steps scroll sideways, so bring the current one into view without moving the page.
  useEffect(() => {
    const step = bar.current?.querySelector<HTMLElement>('[aria-current]');
    if (bar.current && step) bar.current.scrollLeft = step.offsetLeft - (bar.current.clientWidth - step.offsetWidth) / 2;
  }, [tab]);
  return <nav ref={bar} aria-label="Assistance steps" className="relative mx-auto mb-6 max-w-7xl overflow-x-auto rounded-lg border border-gov-line bg-white">
    <ol className="flex min-w-max sm:min-w-0">{steps.map(([id, label], index) => {
      const current = id === tab;
      return <li key={id} className="flex-1 border-r border-gov-line last:border-r-0">
        <button type="button" aria-current={current ? 'step' : undefined} onClick={() => onOpen(id)}
          className={`flex h-full w-full cursor-pointer items-center gap-2.5 px-4 py-3 text-left text-sm ${current ? 'bg-gov-green-soft font-bold text-gov-forest' : 'text-slate-700 hover:bg-slate-50'}`}>
          <span aria-hidden="true" className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold ${current ? 'bg-gov-forest text-white' : 'bg-slate-200 text-slate-800'}`}>{index + 1}</span>{label}
        </button></li>;
    })}</ol>
  </nav>;
}
