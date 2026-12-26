import { gpsAccuracyText } from './gpsCheck.ts';
import type { FarmParcel } from '../types';
import { hasFarmPoint } from './landOverlap.ts';
import { calculateCropGrowthStage } from './riceVarieties.ts';

export interface RecordColumn { id: string; label: string; value: (parcel: FarmParcel) => string; sort?: (parcel: FarmParcel) => number }

/** Values that depend on the season chosen in the filters. Empty text means nothing is recorded. */
export interface CropFacts { variety: string; seedType: string; tenure: string; ecosystem: string; season: string; production?: number; status: string }

export const farmArea = (parcel: FarmParcel) => Number(parcel.areaHa || parcel.weightKg || 0);
const recorded = (value?: string | null) => {
  const text = String(value ?? '').trim();
  return /^(?:n\/a|not yet assigned|not recorded|unrecorded|unknown|[-—])$/i.test(text) ? '' : text;
};
const time = (value?: string) => { const result = Date.parse(value || ''); return Number.isFinite(result) ? result : 0; };

export function mapStatus(parcel: FarmParcel) {
  const corners = Math.max(parcel.boundaryCoords?.length || 0, Array.isArray(parcel.polygonCoords) ? parcel.polygonCoords.length : 0);
  return corners >= 3 ? 'Boundary mapped' : hasFarmPoint(parcel) ? 'GPS point' : 'Not mapped';
}

/** Days since planting while the crop is still in the field. */
export function cropDays(parcel: FarmParcel, facts: Pick<CropFacts, 'variety' | 'status'>, now = new Date()) {
  if (!parcel.plantingDate || !/standing|not recorded|^$/i.test(facts.status)) return null;
  const growth = calculateCropGrowthStage(parcel.plantingDate, facts.variety, now);
  return growth.stage === 'N/A' || growth.stage === 'Scheduled' || growth.dap > growth.maturityDays + 60 ? null : growth.dap;
}

/** Every column of the records table, in the order staff see it. Custom fields of the office come last. */
export function recordColumns({ parcels, crop, date, precision = 2, now = new Date() }: {
  parcels: FarmParcel[];
  crop: (parcel: FarmParcel) => CropFacts;
  date: (value?: string) => string;
  precision?: number;
  now?: Date;
}): RecordColumn[] {
  const day = (value?: string) => recorded(value) ? date(value) : '';
  const growth = (parcel: FarmParcel) => calculateCropGrowthStage(parcel.plantingDate, crop(parcel).variety || parcel.breed, now);
  const custom = [...new Set(parcels.flatMap((parcel) => Object.keys(parcel.customFields || {})))].sort();
  return [
    { id: 'variety', label: 'Rice Variety', value: (parcel) => crop(parcel).variety },
    { id: 'seedType', label: 'Seed Type', value: (parcel) => crop(parcel).seedType },
    { id: 'tenure', label: 'Tenure', value: (parcel) => crop(parcel).tenure },
    { id: 'barangay', label: 'Barangay', value: (parcel) => parcel.barangay },
    { id: 'planted', label: 'Planting Date', value: (parcel) => day(parcel.plantingDate), sort: (parcel) => time(parcel.plantingDate) },
    { id: 'age', label: 'Crop Age', value: (parcel) => { const days = cropDays(parcel, crop(parcel), now); return days === null ? '' : `${days} ${days === 1 ? 'day' : 'days'}`; }, sort: (parcel) => cropDays(parcel, crop(parcel), now) ?? -1 },
    { id: 'area', label: 'Farm Area', value: (parcel) => farmArea(parcel) > 0 ? `${farmArea(parcel).toFixed(precision)} ha` : '', sort: farmArea },
    { id: 'production', label: 'Production', value: (parcel) => { const volume = crop(parcel).production; return volume === undefined ? '' : `${volume.toFixed(2)} MT`; }, sort: (parcel) => crop(parcel).production ?? -1 },
    { id: 'ecosystem', label: 'Ecosystem', value: (parcel) => crop(parcel).ecosystem },
    { id: 'scale', label: 'Farm Scale', value: (parcel) => { const area = farmArea(parcel); return !area ? '' : area < 2 ? 'Smallholder' : area <= 5 ? 'Medium' : 'Commercial'; }, sort: farmArea },
    { id: 'map', label: 'GIS Status', value: mapStatus },
    { id: 'verification', label: 'Verification', value: (parcel) => parcel.farmerVerificationStatus === 'Rejected' ? 'Rejected' : parcel.parcelVerificationStatus || 'Pending Verification' },
    { id: 'status', label: 'Status', value: (parcel) => crop(parcel).status || (recorded(parcel.plantingDate) ? growth(parcel).stage : 'No crop recorded') },
    { id: 'purok', label: 'Purok', value: (parcel) => recorded(parcel.purok) },
    { id: 'address', label: 'Residential Address', value: (parcel) => recorded(parcel.residential_address || parcel.address) },
    { id: 'birthday', label: 'Farmer Birthday', value: (parcel) => day(parcel.birthday), sort: (parcel) => time(parcel.birthday) },
    { id: 'farmerSex', label: 'Sex', value: (parcel) => recorded(parcel.farmerSex) },
    { id: 'contact', label: 'Contact Number', value: (parcel) => recorded(parcel.contactNumber) },
    { id: 'email', label: 'Email', value: (parcel) => recorded(parcel.farmerEmail) },
    { id: 'rsbsa', label: 'RSBSA Number', value: (parcel) => recorded(parcel.swineNameOrId || parcel.rsbsa_no) },
    { id: 'harvest', label: 'Estimated Harvest', value: (parcel) => cropDays(parcel, crop(parcel), now) === null ? '' : date(growth(parcel).estimatedHarvestDate), sort: (parcel) => cropDays(parcel, crop(parcel), now) === null ? 0 : time(growth(parcel).estimatedHarvestDate) },
    { id: 'season', label: 'Cropping Season', value: (parcel) => crop(parcel).season },
    { id: 'irrigation', label: 'Irrigators Association', value: (parcel) => recorded(parcel.irrigationAssociation) },
    { id: 'officer', label: 'Assigned LFT', value: (parcel) => recorded(parcel.focalPerson) },
    { id: 'gps', label: 'GPS Coordinates (Farm Location)', value: (parcel) => hasFarmPoint(parcel) ? `${parcel.lat.toFixed(6)}, ${parcel.lng.toFixed(6)}` : '' },
    { id: 'gpsAccuracy', label: 'GPS Accuracy', value: gpsAccuracyText, sort: (parcel) => parcel.gpsAccuracyMeters ?? Infinity },
    { id: 'registered', label: 'Date Registered', value: (parcel) => day(parcel.registrationDate), sort: (parcel) => time(parcel.registrationDate) },
    ...custom.map((name): RecordColumn => ({ id: 'custom:' + name, label: name, value: (parcel) => recorded(parcel.customFields?.[name]) }))
  ];
}

/** Keeps rows whose value contains every text typed in the column filters. */
export function matchesColumns(parcel: FarmParcel, columns: RecordColumn[], filters: Record<string, string>) {
  return columns.every((column) => { const text = filters[column.id]?.trim().toLowerCase(); return !text || column.value(parcel).toLowerCase().includes(text); });
}

export function sortByColumn(parcels: FarmParcel[], column: { value: (parcel: FarmParcel) => string; sort?: (parcel: FarmParcel) => number }, descending: boolean) {
  const compare = (a: FarmParcel, b: FarmParcel) => {
    if (column.sort) return column.sort(a) - column.sort(b);
    const [left, right] = [column.value(a), column.value(b)];
    // Blank values stay at the end in both directions.
    if (!left || !right) return left === right ? 0 : (left ? -1 : 1) * (descending ? -1 : 1);
    return left.localeCompare(right, 'en', { numeric: true, sensitivity: 'base' });
  };
  return parcels.map((parcel, index) => ({ parcel, index })).sort((a, b) => compare(a.parcel, b.parcel) * (descending ? -1 : 1) || a.index - b.index).map(({ parcel }) => parcel);
}
