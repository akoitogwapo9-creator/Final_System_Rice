import { useState } from 'react';
import { matchesWords } from '../data/aidPriority';
import { farmLabel } from '../data/officeRegistry';
import type { FarmParcel } from '../types';
import { OFFICE_INPUT_CLASS } from './OfficeFormPrimitives';

/** Finds one farm by typing a name. */
export function FarmerPicker({ parcels, value, onChange, label = 'Farmer' }: { parcels: FarmParcel[]; value: FarmParcel | null; onChange: (parcel: FarmParcel | null) => void; label?: string }) {
  const [query, setQuery] = useState('');
  if (value) return <div className="text-sm"><span className="block font-semibold">{label}</span><div className="mt-1 flex items-center justify-between gap-3 rounded border border-gov-line bg-gov-green-soft p-3">
    <span><strong className="block">{value.raiserName}</strong>{value.barangay}, {farmLabel(value)}</span><button type="button" className="gov-btn gov-btn-secondary shrink-0" onClick={() => { onChange(null); setQuery(''); }}>Change</button></div></div>;
  const found = query.trim() ? parcels.filter((parcel) => matchesWords(`${parcel.raiserName} ${parcel.barangay} ${parcel.swineNameOrId} ${parcel.tagNumber}`, query)).slice(0, 8) : [];
  return <div><label className="block text-sm font-semibold">{label}<input type="search" value={query} placeholder="Type a name" onChange={(event) => setQuery(event.target.value)} className={`${OFFICE_INPUT_CLASS} mt-1 !text-sm`} /></label>
    {query.trim() && (found.length ? <ul className="mt-1 max-h-56 divide-y divide-gov-line overflow-auto rounded border border-gov-line">{found.map((parcel) => <li key={parcel.tagNumber}><button type="button" className="w-full cursor-pointer p-2.5 text-left text-sm hover:bg-gov-green-soft" onClick={() => onChange(parcel)}><strong>{parcel.raiserName}</strong><span className="block text-gov-muted">{parcel.barangay}, {farmLabel(parcel)}</span></button></li>)}</ul> : <p className="mt-1 text-sm">No farmer matches.</p>)}</div>;
}
