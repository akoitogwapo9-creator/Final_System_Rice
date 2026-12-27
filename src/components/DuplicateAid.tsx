import { useState } from 'react';
import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { OfficePanel } from './OfficeFormPrimitives';
import type { SubsidyHistoryEntry } from '../types';

const KEY = 'silago_duplicates_closed';
const wasClosed = () => { try { return localStorage.getItem(KEY) === 'yes'; } catch { return false; } };

/** Possible repeat releases, one line per farmer. Opening a line shows the records to compare. */
export function DuplicateAid({ groups, action }: { groups: { reason: 'Same program' | 'Same season'; entries: SubsidyHistoryEntry[] }[]; action: (entry: SubsidyHistoryEntry) => ReactNode }) {
  const [closed, setClosed] = useState(wasClosed);
  const [open, setOpen] = useState<string[]>([]);
  const ids = groups.map((group) => group.entries[0].id), all = ids.length > 0 && ids.every((id) => open.includes(id));
  const minimize = () => { setClosed(!closed); try { localStorage.setItem(KEY, closed ? 'no' : 'yes'); } catch {} };
  if (!groups.length) return <p role="status" className="rounded-lg border border-gov-line bg-white p-4 text-sm"><strong>No duplicates found.</strong> Every farmer on record received each input once per season.</p>;
  return <OfficePanel noPadding title={`Possible duplicates, ${groups.length}`} subtitle={closed ? undefined : 'Click a farmer to compare the records with the signed receipts. Delete a record only if it was typed twice.'}
    rightContent={<>{!closed && <button type="button" className="gov-btn gov-btn-secondary" onClick={() => setOpen(all ? [] : ids)}>{all ? 'Close all' : 'Open all'}</button>}
      <button type="button" className="gov-btn gov-btn-secondary" aria-expanded={!closed} onClick={minimize}>{closed ? 'Show duplicates' : 'Minimize'}</button></>}>
    {!closed && <ul className="divide-y divide-gov-line text-sm">{groups.map(({ reason, entries }) => {
      const id = entries[0].id, shown = open.includes(id);
      return <li key={id}>
        <button type="button" aria-expanded={shown} onClick={() => setOpen(shown ? open.filter((item) => item !== id) : [...open, id])} className="flex w-full cursor-pointer items-center justify-between gap-4 px-4 py-3 text-left hover:bg-amber-50 sm:px-6">
          <span><strong className="text-base">{entries[0].ownerName}</strong><span className="block text-gov-muted">{entries[0].barangay}. {reason === 'Same program' ? 'Recorded more than once in the same program.' : 'Received the same input within one season.'}</span></span>
          <span className="flex shrink-0 items-center gap-2 font-semibold text-amber-950">{entries.length} records<ChevronDown aria-hidden="true" className={`h-5 w-5 transition-transform motion-reduce:transition-none ${shown ? 'rotate-180' : ''}`} /></span></button>
        {shown && <ul className="divide-y divide-amber-200 border-t border-amber-200 bg-amber-50 px-4 sm:px-6">{entries.map((entry) => <li key={entry.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
          <span className="min-w-0">{entry.dateGiven || 'No date'}: {entry.itemGiven}, {entry.quantityGiven}. {entry.programTitle}{entry.slipOrVoucherNo && `, receipt ${entry.slipOrVoucherNo}`}</span>{action(entry)}</li>)}</ul>}
      </li>; })}</ul>}
  </OfficePanel>;
}
