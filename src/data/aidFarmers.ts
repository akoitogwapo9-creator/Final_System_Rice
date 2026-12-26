import type { FarmParcel, SubsidyCategory } from '../types';
import { farmerKey } from './officeRegistry.ts';

export interface AidLine { id: string; parcelTag: string; ownerName: string; barangay: string; inputType: SubsidyCategory; itemGiven: string; quantityGiven: string; dateGiven: string }
export interface AidFarmer { key: string; name: string; barangay: string; parcel?: FarmParcel; listed: boolean; count: number; seed?: AidLine; fertilizer?: AidLine; pesticide?: AidLine; other?: AidLine; last: string }

/** One row for every farmer in the registry, with the latest of each kind of assistance. People no longer in the list keep their row if they received. */
export function aidByFarmer(parcels: FarmParcel[], lines: AidLine[]): AidFarmer[] {
  const rows = new Map<string, AidFarmer>();
  const byTag = new Map(parcels.map((parcel) => [parcel.tagNumber, parcel]));
  for (const parcel of parcels) {
    const key = farmerKey(parcel);
    if (!parcel.isArchived && !rows.has(key)) rows.set(key, { key, name: parcel.raiserName, barangay: parcel.barangay, parcel, listed: true, count: 0, last: '' });
  }
  for (const line of lines) {
    const parcel = byTag.get(line.parcelTag);
    const key = parcel ? farmerKey(parcel) : `${line.parcelTag}/${line.ownerName}`;
    const row = rows.get(key) || { key, name: line.ownerName, barangay: line.barangay, parcel, listed: false, count: 0, last: '' };
    rows.set(key, row);
    row.count++;
    const kind = line.inputType === 'Seedlings / Seeds' ? 'seed' : line.inputType === 'Fertilizer' ? 'fertilizer' : line.inputType === 'Pesticide' ? 'pesticide' : 'other';
    if (!row[kind] || line.dateGiven > row[kind]!.dateGiven) row[kind] = line;
    if (line.dateGiven > row.last) row.last = line.dateGiven;
  }
  return [...rows.values()].sort((a, b) => b.last.localeCompare(a.last) || b.count - a.count || a.name.localeCompare(b.name));
}
