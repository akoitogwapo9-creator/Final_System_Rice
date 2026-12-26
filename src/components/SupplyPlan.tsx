import { useMemo } from 'react';
import type { AidSources } from '../data/aidPriority';
import { supplyPlan } from '../data/aidSummary';
import type { StockLine, SupplyProgram } from '../data/aidSummary';
import type { PriorityChange } from '../data/aidRules';
import type { FarmParcel } from '../types';

const count = (value: number, unit: string) => `${value.toLocaleString('en-PH', { maximumFractionDigits: 2 })} ${unit === 'bag' || unit === 'pack' ? (value === 1 ? unit : unit + 's') : unit}`;

/** What to order: the farmers still waiting in each open program against the stock on hand. */
export function SupplyPlan({ programs, parcels, stock, sources, changes }: { changes: PriorityChange[]; programs: SupplyProgram[]; parcels: FarmParcel[]; stock: StockLine[]; sources: AidSources }) {
  const rows = useMemo(() => supplyPlan({ programs, parcels, stock, changes, ...sources }), [programs, parcels, stock, changes, sources.releases, sources.history, sources.claims]);
  if (!rows.length) return null;
  return <section aria-labelledby="supply-title" className="rounded-lg border border-gov-line bg-white p-4 sm:p-5">
    <h2 id="supply-title" className="text-lg font-bold">Is the stock enough?</h2>
    <p className="text-sm text-gov-muted">Based on farmers who have not received yet and the amount set in each program. The earliest release day is filled first.</p>
    <ul className="mt-3 divide-y divide-gov-line">{rows.map((row) => <li key={row.program.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3 text-sm">
      <span className="min-w-0"><strong className="block">{row.program.title}</strong><span className="text-gov-muted">{row.farmers} {row.farmers === 1 ? 'farmer' : 'farmers'} waiting{row.need !== null && `, needs ${count(row.need, row.unit)}, ${count(row.ready || 0, row.unit)} ready`}</span>
        {row.unknown > 0 && <span className="block text-amber-900">{row.unknown} {row.unknown === 1 ? 'farmer has' : 'farmers have'} no confirmed farm size, so the real need is higher.</span>}</span>
      {row.need === null ? <span className="text-gov-muted">Compare this one by hand</span> : row.short ? <strong className="rounded bg-red-100 px-2 py-1 text-red-900">Short by {count(row.short, row.unit)}</strong> :
        <strong className="rounded bg-emerald-100 px-2 py-1 text-emerald-950">{row.farmers ? 'Enough' : 'Everyone is served'}</strong>}
    </li>)}</ul>
  </section>;
}
