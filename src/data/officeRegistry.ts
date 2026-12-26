import type { FarmParcel } from '../types';

export const VERIFICATION_STATUSES = [
  'Pending Verification', 'Verified by MAO', 'Flagged / Needs Revision'
] as const;
/** A farmer registration can also be rejected, with a reason. A farm lot cannot. */
export const FARMER_STATUSES = [...VERIFICATION_STATUSES, 'Rejected'] as const;

export const rsbsaReference = (value?: string) =>
  (value || '').trim().toUpperCase().replace(/^RSBSA[ -]+/, '').replace(/\s*-\s*/g, '-');

export const isRsbsaReference = (value: string) => /^\d{2}-\d{2}-\d{2}-\d{3}-\d{6}$/.test(value);

export function farmerKey(parcel: FarmParcel) {
  const reference = rsbsaReference(parcel.swineNameOrId || parcel.rsbsa_no);
  return parcel.farmerGroupId || (reference && reference !== 'NO RSBSA' ? reference : parcel.tagNumber);
}

export function groupFarmerParcels(parcels: FarmParcel[]) {
  return [...new Map(parcels.map((parcel) => [farmerKey(parcel), parcel])).values()];
}

export function farmLabel(parcel: FarmParcel) {
  return parcel.farmLabel || 'Farm 1';
}

export function boundaryKey(boundary?: [number, number][]) {
  const points = (boundary || []).map(([lat, lng]) => `${lat.toFixed(6)},${lng.toFixed(6)}`);
  return [...new Set(points)].sort().join('|');
}

// Paginate farmers as units. Each parcel remains independently selectable.
export function groupRegistryRows(parcels: FarmParcel[]) {
  const groups = new Map<string, FarmParcel[]>();
  for (const p of parcels) {
    const key = farmerKey(p);
    const group = groups.get(key);
    if (group) group.push(p);
    else groups.set(key, [p]);
  }
  return Array.from(groups.values());
}

export function newLocalReference() {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return 'SLG-REF-' + Array.from(bytes, b=>b.toString(16).padStart(2,'0')).join('').toUpperCase();
}

export function displayFarmerReference(parcel: FarmParcel) {
  const official = rsbsaReference(parcel.swineNameOrId || parcel.rsbsa_no);
  if (official && official !== 'NO RSBSA') return official;
  const key=farmerKey(parcel);
  return key.startsWith('SLG-REF-') ? key : 'Local · ' + key;
}

export function formatRsbsaInput(value:string) {
  const digits=value.replace(/[\s-]/g,'');
  if (!/^\d{1,15}$/.test(digits)) return value;
  return [digits.slice(0,2),digits.slice(2,4),digits.slice(4,6),digits.slice(6,9),digits.slice(9)].filter(Boolean).join('-');
}
