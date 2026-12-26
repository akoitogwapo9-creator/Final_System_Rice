import { HandHeart, History, ClipboardList, Package } from 'lucide-react';
import type { PortalTab } from '../types';

export const AID_TABS: PortalTab[] = ['subsidies', 'aid_programs', 'aid_priority', 'aid_stock', 'aid_history'];
const TABS = [
  { tab: 'subsidies', name: 'Give', text: 'Save who receives today', icon: HandHeart, admin: false },
  { tab: 'aid_programs', name: 'Programs', text: 'What to give, and who goes first', icon: ClipboardList, admin: true },
  { tab: 'aid_stock', name: 'Stock', text: 'What is left in the office', icon: Package, admin: false },
  { tab: 'aid_history', name: 'History', text: 'Who already received', icon: History, admin: true }
] as const;

/** One page for all seed, fertilizer and pesticide work. The priority list belongs to its program. */
export function AidTabs({ active, isAdmin, onOpen }: { active: PortalTab; isAdmin: boolean; onOpen: (tab: PortalTab) => void }) {
  const current = active === 'aid_priority' ? 'aid_programs' : active;
  const tabs = TABS.filter((item) => isAdmin || !item.admin);
  return <header className="mx-auto mb-6 max-w-7xl">
    <h1 className="text-3xl font-extrabold leading-tight tracking-tight text-gov-ink">Agricultural Assistance</h1>
    <p className="mt-1 text-gov-muted">Seed, Fertilizer & Pesticide Distribution</p>
    <nav aria-label="Agricultural assistance" className={`mt-4 grid grid-cols-2 gap-2 ${tabs.length > 2 ? 'lg:grid-cols-4' : ''}`}>{tabs.map(({ tab, name, text, icon: Icon }) => {
      const on = current === tab;
      return <button key={tab} type="button" aria-current={on ? 'page' : undefined} onClick={() => onOpen(tab)}
        className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-left sm:p-4 ${on ? 'border-gov-forest bg-gov-forest text-white' : 'border-gov-line bg-white text-gov-ink hover:border-gov-green'}`}>
        <Icon aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" /><span className="min-w-0"><strong className="block text-base">{name}</strong><span className={`block text-sm ${on ? 'text-white' : 'text-gov-muted'}`}>{text}</span></span></button>;
    })}</nav>
  </header>;
}
