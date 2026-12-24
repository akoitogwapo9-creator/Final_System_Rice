import type { FarmParcel } from '../types';
import { farmerKey, rsbsaReference } from './officeRegistry.ts';

const plain = (text = '') => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const words = (text = '') => plain(text).split(/[^a-z0-9]+/).filter((word) => word && !/^[a-z]$/.test(word)).sort().join(' ');
const shortName = (text = '') => {
  const [family = '', given = ''] = plain(text).split(',');
  const first = given.match(/[a-z0-9]{2,}/)?.[0];
  return words(family) && first ? `${words(family)}/${first}` : '';
};
const reference = (parcel: FarmParcel) => { const value = rsbsaReference(parcel.swineNameOrId || parcel.rsbsa_no); return value === 'NO RSBSA' ? '' : value; };

/** The same rule as the database. A middle name or spelling order may differ; a different birthday means another person. */
export function samePerson(a: FarmParcel, b: FarmParcel) {
  const bornA = (a.birthday || '').trim(), bornB = (b.birthday || '').trim(), name = words(a.raiserName);
  if (bornA && bornB) return bornA === bornB && (name === words(b.raiserName) || (shortName(a.raiserName) !== '' && shortName(a.raiserName) === shortName(b.raiserName)));
  if (reference(a) && reference(b) && reference(a) !== reference(b)) return false;
  return name !== '' && name === words(b.raiserName);
}

/** For each farmer, the other registrations that look like the same person. */
export function otherRegistrations(parcels: FarmParcel[]) {
  const farmers = [...new Map(parcels.map((parcel) => [farmerKey(parcel), parcel])).values()];
  const buckets = new Map<string, FarmParcel[]>();
  const keysOf = (parcel: FarmParcel) => [...new Set([words(parcel.raiserName), shortName(parcel.raiserName)].filter(Boolean))];
  for (const parcel of farmers) for (const key of keysOf(parcel)) buckets.set(key, [...(buckets.get(key) || []), parcel]);
  const found = new Map<string, FarmParcel[]>();
  for (const parcel of farmers) {
    const others = [...new Set(keysOf(parcel).flatMap((key) => buckets.get(key)!))].filter((other) => other !== parcel && samePerson(parcel, other));
    if (others.length) found.set(farmerKey(parcel), others);
  }
  return found;
}

/** One key for every registration of the same person, so their assistance is counted together. */
export function personKeys(parcels: FarmParcel[]) {
  const others = otherRegistrations(parcels);
  return new Map(parcels.map((parcel) => { const key = farmerKey(parcel); return [key, [key, ...(others.get(key) || []).map(farmerKey)].sort()[0]]; }));
}
