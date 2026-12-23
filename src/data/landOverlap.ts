import type { FarmParcel } from '../types';
import { farmerKey } from './officeRegistry.ts';

type Land = Pick<FarmParcel, 'tagNumber' | 'lat' | 'lng' | 'boundaryCoords'>;

// Town center points that older saves used when a farm had no GPS. They are not farm locations.
const PLACEHOLDERS = [[10.5312, 125.1643], [10.5335, 125.162]];

export const hasFarmPoint = (land: Pick<FarmParcel, 'lat' | 'lng'>) => Boolean(Number(land.lat) && Number(land.lng)) &&
  !PLACEHOLDERS.some(([lat, lng]) => Math.abs(Number(land.lat) - lat) < 0.000001 && Math.abs(Number(land.lng) - lng) < 0.000001);

function contains(boundary: [number, number][] | undefined, lat: number, lng: number) {
  if (!boundary || boundary.length < 3) return false;
  let inside = false;
  for (let i = 0, j = boundary.length - 1; i < boundary.length; j = i++) {
    const [aLat, aLng] = boundary[i];
    const [bLat, bLng] = boundary[j];
    if ((aLng > lng) !== (bLng > lng) && lat < ((bLat - aLat) * (lng - aLng)) / (bLng - aLng) + aLat) inside = !inside;
  }
  return inside;
}

/** True when two records share a GPS point or the center of one lies inside the other's boundary. */
export function sharesLand(a: Land, b: Land) {
  if (!hasFarmPoint(a) || !hasFarmPoint(b)) return false;
  const [aLat, aLng, bLat, bLng] = [a.lat, a.lng, b.lat, b.lng].map(Number);
  return (Math.abs(aLat - bLat) < 0.00001 && Math.abs(aLng - bLng) < 0.00001) ||
    contains(a.boundaryCoords, bLat, bLng) || contains(b.boundaryCoords, aLat, aLng);
}

/** Active parcels of other farmers on the same land, such as an owner and a tenant registered separately. */
export function landConflicts(parcel: FarmParcel, parcels: FarmParcel[]) {
  const key = farmerKey(parcel);
  return parcels.filter((other) => !other.isArchived && other.tagNumber !== parcel.tagNumber &&
    farmerKey(other) !== key && sharesLand(parcel, other));
}
