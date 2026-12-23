import type { FarmParcel, SeasonalProductionRecord } from '../types';
import type { DistributionEntry } from '../utils/officeDistribution';
import { harvestBoard } from './farmPlan.ts';

const DAMAGED = 'Crop Failure / Damaged';
const YEAR = 366 * 86400000;

/** Field note set by "Mark Ready for Harvest" in the records table. */
export const READY_NOTE = 'Ready for harvest';

export const currentCrop = (parcel: FarmParcel) =>
  parcel.seasonalRecords?.find((record) => record.plantingDate && record.plantingDate === parcel.plantingDate);

/** Fields near harvest, with the harvest date and buyer saved on the current crop record. */
export function harvestRegistry(parcels: FarmParcel[], now = new Date()) {
  return harvestBoard(parcels, now).map((row) => {
    const notes = currentCrop(row.parcel)?.fieldNotes || {};
    const schedule = notes['Harvest schedule'] || '';
    // A harvest day that has passed no longer hides a late field.
    const upcoming = schedule >= new Date(now.getTime() + 8 * 3600000).toISOString().slice(0, 10);
    return { ...row, schedule, upcoming, buyer: notes['Harvest buyer'] || '', hauler: notes['Harvest hauler'] || '' };
  });
}

export type HealthLevel = 'Red' | 'Yellow' | 'Green' | 'No recent record';

const recordTime = (record: SeasonalProductionRecord) =>
  Date.parse(record.actualHarvestDate || record.recordedAt || record.plantingDate || '');

/** Barangay condition from field records in the last 12 months. No record is never shown as safe. */
export function cropHealth(parcels: FarmParcel[], barangays: string[], now = new Date()) {
  const active = parcels.filter((parcel) => !parcel.isArchived);
  const late = new Set(harvestBoard(active, now).filter((row) => row.status === 'Overdue').map((row) => row.parcel.tagNumber));
  return barangays.map((barangay) => {
    const own = active.filter((parcel) => parcel.barangay === barangay);
    const recent = own.flatMap((parcel) => parcel.seasonalRecords || []).filter((record) => {
      const time = recordTime(record);
      return Number.isFinite(time) && now.getTime() - time <= YEAR;
    });
    const damaged = recent.filter((record) => record.productionStatus === DAMAGED);
    const kuhol = Math.max(0, ...recent.map((record) => Number(record.fieldNotes?.['Golden kuhol damage (%)']) || 0));
    const overdue = own.filter((parcel) => late.has(parcel.tagNumber)).length;
    const level: HealthLevel = (recent.length && damaged.length / recent.length >= 0.25) || kuhol >= 30 ? 'Red' :
      damaged.length || kuhol >= 10 || overdue ? 'Yellow' : recent.length ? 'Green' : 'No recent record';
    const notes = [...new Set(damaged.map((record) => record.fieldNotes?.['Damage or yield explanation']?.trim()).filter((note): note is string => Boolean(note)))];
    return { barangay, farms: own.length, records: recent.length, damaged: damaged.length, kuhol, overdue, level, notes };
  });
}

export interface ActivityEntry { id: string; time: number; staff: string; module: string; barangay: string; record: string; detail: string }

/** Work recorded in the registry itself. The full audit log stays with the super admin. */
export function activityFeed(parcels: FarmParcel[], releases: DistributionEntry[]): ActivityEntry[] {
  const entries: ActivityEntry[] = parcels.flatMap((parcel) => {
    const base = { barangay: parcel.barangay, record: `${parcel.raiserName}, ${parcel.tagNumber}` };
    return [
      { ...base, id: parcel.tagNumber + '-r', time: Date.parse(parcel.registrationDate || ''), staff: '', module: 'Registration', detail: 'Farm registered' },
      { ...base, id: parcel.tagNumber + '-v', time: Date.parse(parcel.parcelVerifiedAt || ''), staff: parcel.parcelVerifiedBy || '', module: 'Verification', detail: parcel.parcelVerificationStatus || 'Reviewed' },
      ...(parcel.seasonalRecords || []).map((record, index) => ({ ...base, id: `${parcel.tagNumber}-c${index}`, time: Date.parse(record.recordedAt || ''),
        staff: record.lftOfficerName || '', module: 'Crop records', detail: [record.productionStatus, record.seedVariety, record.seasonName].filter(Boolean).join(', ') }))
    ];
  });
  entries.push(...releases.map((entry) => ({ id: entry.id, time: Date.parse(entry.recorded_at), staff: entry.recorded_by || '', module: 'Distribution', barangay: entry.barangay || '',
    record: entry.farmer_name ? `${entry.farmer_name}, ${entry.parcel_id}` : 'Municipal stock', detail: `${entry.entry_type}: ${entry.item}, ${entry.quantity} ${entry.unit}` })));
  return entries.filter((entry) => Number.isFinite(entry.time)).sort((a, b) => b.time - a.time);
}

export function csvText(rows: unknown[][]) {
  return rows.map((row) => row.map((value) => {
    const text = String(value ?? '');
    return `"${(typeof value !== 'number' && /^[=+@\-\t]/.test(text) ? "'" : '') + text.replaceAll('"', '""')}"`;
  }).join(',')).join('\r\n');
}
