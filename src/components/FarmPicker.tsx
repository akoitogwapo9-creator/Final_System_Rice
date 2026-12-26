import { useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { matchesWords } from '../data/aidPriority';
import { isUserAuthorizedForBarangay } from '../data/barangays';
import { farmLabel } from '../data/officeRegistry';
import type { FarmParcel } from '../types';

export const farmArea = (parcel: FarmParcel) => Number(parcel.areaHa || parcel.weightKg) || 0;
export const FIELD = 'mt-1 block w-full rounded border border-gov-line-strong bg-white px-3 py-2.5 text-sm text-gov-ink outline-none focus:border-gov-green focus:ring-1 focus:ring-gov-green';
export const todayInManila = () => new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);

/** Finds a farm by farmer name, farm ID or barangay. Only farms the signed-in officer may work on are listed. */
export function FarmPicker({ value, onPick }: { value: FarmParcel | null; onPick: (parcel: FarmParcel | null) => void }) {
  const { parcels, currentUser } = useApp();
  const [search, setSearch] = useState('');
  const allowed = useMemo(() => parcels.filter((parcel) => !parcel.isArchived && isUserAuthorizedForBarangay(currentUser, parcel.barangay)), [parcels, currentUser]);
  if (value) return <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-emerald-50 p-3 text-sm">
    <span><strong className="block">{value.raiserName}</strong>{farmLabel(value)}, {value.barangay}, {farmArea(value) ? `${farmArea(value)} ha` : 'area not recorded'}</span>
    <button type="button" className="gov-btn gov-btn-secondary" onClick={() => onPick(null)}>Choose another farm</button></div>;
  const found = search.trim() ? allowed.filter((parcel) => matchesWords(`${parcel.raiserName} ${parcel.tagNumber} ${parcel.barangay}`, search)) : [];
  return <div className="text-sm"><label className="font-semibold">Farmer or farm ID<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Type a name" className={FIELD} /></label>
    {search.trim() && (found.length ? <ul aria-label="Matching farms" className="mt-2 divide-y divide-gov-line rounded border border-gov-line">{found.slice(0, 6).map((parcel) => <li key={parcel.tagNumber}>
      <button type="button" className="min-h-11 w-full px-3 py-2 text-left hover:bg-emerald-50" onClick={() => { onPick(parcel); setSearch(''); }}><strong>{parcel.raiserName}</strong>, {farmLabel(parcel)}, {parcel.barangay}</button></li>)}
      {found.length > 6 && <li className="px-3 py-2 text-gov-muted">{found.length - 6} more. Type more of the name.</li>}</ul> : <p role="status" className="mt-2 text-gov-muted">No farm matches.</p>)}
  </div>;
}
