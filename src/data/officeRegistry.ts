import { getRecordedCropValue } from './seasonalProduction';
import type { FarmParcel } from '../types';

export const VERIFICATION_STATUSES = [
  'Pending Verification', 'Verified by MAO', 'Flagged / Needs Revision'
] as const;

export const rsbsaReference = (value?: string) =>
  (value || '').trim().toUpperCase().replace(/^RSBSA[ -]+/, '').replace(/\s*-\s*/g, '-');

export const isRsbsaReference = (value: string) => /^\d{2}-\d{2}-\d{2}-\d{3}-\d{6}$/.test(value);

export function farmerReference(parcel: Pick<FarmParcel, 'rsbsa_no' | 'swineNameOrId'>) {
  return [parcel.rsbsa_no, parcel.swineNameOrId]
    .map(value => rsbsaReference(getRecordedCropValue(value).split('·')[0]))
    .find(reference => reference && reference !== 'NO RSBSA') || '';
}

export function farmerKey(parcel: FarmParcel) {
  return farmerReference(parcel) || parcel.farmerGroupId || parcel.tagNumber;
}

export function getParcelArea(parcel: FarmParcel) {
  if (parcel.areaHa === null) return undefined;
  const area = parcel.areaHa ?? parcel.farm_area_ha ?? parcel.weightKg;
  return Number.isFinite(area) ? area : undefined;
}

export function formatParcelArea(area: number | undefined, precision: number) {
  return area === undefined ? 'N/A' : `${area.toFixed(precision)} ha`;
}

export function getSurveyCoordinates(lat: number, lng: number): [number, number] | undefined {
  if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && (lat !== 0 || lng !== 0)) return [lat, lng];
}

export function parcelDescription(parcel: FarmParcel) {
  const area = formatParcelArea(getParcelArea(parcel), 2);
  return `${farmLabel(parcel)} — Brgy. ${parcel.barangay} · ${area} · ${parcel.ecosystem || parcel.purpose || 'Ecosystem not recorded'}`;
}

export function groupFarmerParcels(parcels: FarmParcel[]) {
  return [...new Map(parcels.map((parcel) => [farmerKey(parcel), parcel])).values()];
}

export function farmLabel(parcel: FarmParcel) {
  return parcel.farmLabel || 'Farm 1';
}

export function nextAvailableFarmLabels(parcels: FarmParcel[], count: number) {
  const existing = new Set(parcels.map(parcel => farmLabel(parcel)));
  const labels: string[] = [];
  for (let number = 1; labels.length < count; number++) {
    const label = `Farm ${number}`;
    if (!existing.has(label)) labels.push(label);
  }
  return labels;
}

export function boundaryKey(boundary?: [number, number][]) {
  const points = (boundary || []).map(([lat, lng]) => `${lat.toFixed(6)},${lng.toFixed(6)}`);
  return [...new Set(points)].sort().join('|');
}
