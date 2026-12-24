import type { FarmParcel } from '../types';
import type { DistributionEntry } from '../utils/officeDistribution';
import { seasonKey } from './aidPriority.ts';
import { farmerKey } from './officeRegistry.ts';

export interface OpenRequest { entry: DistributionEntry; parcel: FarmParcel; received?: DistributionEntry }

/** Requests still to be answered, oldest first. A later release of the same input closes a request, and so does half a year. */
export function openRequests(log: DistributionEntry[], parcels: FarmParcel[], now = new Date()): OpenRequest[] {
  const byTag = new Map(parcels.map((parcel) => [parcel.tagNumber, parcel]));
  const farmerOf = (entry: DistributionEntry) => { const parcel = byTag.get(entry.parcel_id || ''); return parcel ? farmerKey(parcel) : ''; };
  const releases = log.filter((entry) => entry.entry_type === 'Release');
  const waiting = new Map<string, OpenRequest>();
  for (const entry of [...log].sort((a, b) => Date.parse(b.recorded_at) - Date.parse(a.recorded_at))) {
    const parcel = byTag.get(entry.parcel_id || '');
    if (entry.entry_type !== 'Request' || !parcel || parcel.isArchived || now.getTime() - Date.parse(entry.recorded_at) > 183 * 86400000) continue;
    const key = farmerKey(parcel) + '/' + entry.category;
    const own = releases.filter((item) => item.category === entry.category && farmerOf(item) === farmerKey(parcel));
    if (waiting.has(key) || own.some((item) => Date.parse(item.recorded_at) >= Date.parse(entry.recorded_at))) continue;
    waiting.set(key, { entry, parcel, received: own.find((item) => seasonKey(item.season) === seasonKey(entry.season)) });
  }
  return [...waiting.values()].reverse();
}
