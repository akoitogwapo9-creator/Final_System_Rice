import { ChevronDown } from 'lucide-react';
import type { PortalTab } from '../types';

/** The everyday jobs in plain words, each one opening the page where it is done. */
export function StartHere({ isAdmin, onNavigate, onRegister, onPlanting }: { isAdmin: boolean; onNavigate: (tab: PortalTab) => void; onRegister?: () => void; onPlanting?: () => void }) {
  const go = (tab: PortalTab) => () => onNavigate(tab);
  const groups: [string, [string, (() => void) | undefined][]][] = [
    ['Farmers and farms', [['Register a farmer or a farm', onRegister], ['Find or correct a record', go('eartags')], ['See the farms on the map', go('map')]]],
    ['Crops', [['Record what was planted', onPlanting], ['Get seed, fertilizer or pest advice', go('crop_advisor')], ['Report a pest, flood or complaint', go('field_reports')], ['Set a harvest day', go('harvest')], ['See barangays with crop problems', go('crop_health')]]],
    ['Seed and fertilizer', [['Give to a farmer', go('subsidies')], [isAdmin ? 'Check or add stock' : 'Check what is in stock', go('aid_stock')], ...(isAdmin ? [['See who already received', go('aid_history')], ['Plan a new giveaway', go('aid_programs')], ['Decide who goes first', go('aid_priority')]] as [string, () => void][] : [])]]
  ];
  return <details className="group rounded-xl border border-gov-line bg-white">
    <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 sm:px-5 [&::-webkit-details-marker]:hidden"><h2 className="text-lg font-bold">What do you want to do?</h2><ChevronDown aria-hidden="true" className="h-5 w-5 shrink-0 text-gov-green transition-transform group-open:rotate-180" /></summary>
    <div className="grid px-4 pb-4 sm:px-5 sm:pb-5 gap-x-8 gap-y-5 md:grid-cols-3">{groups.map(([title, jobs]) => <div key={title}>
      <h3 className="border-b border-gov-line pb-2 text-sm font-semibold text-gov-muted">{title}</h3>
      <ul>{jobs.filter(([, open]) => open).map(([name, open]) => <li key={name}><button type="button" onClick={open} className="w-full cursor-pointer rounded-md px-2 py-2.5 text-left text-sm font-semibold text-gov-green hover:bg-gov-green-soft">{name}</button></li>)}</ul>
    </div>)}</div>
  </details>;
}
