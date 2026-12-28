import type { FarmParcel } from '../types';

type Given = { id?: string; entry_type?: string; parcel_id?: string | null; beneficiary_key?: string | null; recorded_at: string; item: string; quantity: number | string; unit: string; season?: string | null; acknowledgment?: string | null; reversed_at?: string | null };
const day = (value: string) => { const date = new Date(value); return Number.isNaN(date.getTime()) ? value : new Date(date.getTime() + 28800000).toISOString().slice(0, 10); };
/** About one kilometer. Enough for the weather, not enough to point at a house. */
const near = (value?: number) => value ? Math.round(value * 100) / 100 : null;

/** What one farmer may read about their own farms. No RSBSA number, contact, birthday, address or exact location. */
export function farmerRecord(farms: FarmParcel[], ledger: Given[], older: Record<string, unknown>[], person: string) {
  const ids = new Set(farms.map((farm) => farm.tagNumber)), text = (value: unknown) => value === undefined || value === null || value === '' ? null : String(value);
  const assistance = [
    ...ledger.filter((row) => row.entry_type === 'Release' && !row.reversed_at && (row.beneficiary_key === person || ids.has(row.parcel_id || '')))
      .map((row) => ({ date: day(row.recorded_at), item: text(row.item), amount: `${Number(row.quantity)} ${row.unit}`, season: text(row.season), receipt: text(row.acknowledgment) })),
    ...older.filter((row) => ids.has(String(row.parcelTag)) && String(row.claimed ?? 'true') === 'true')
      .map((row) => ({ date: text(row.claimedAt ?? row.dateGiven), item: text(row.itemGiven), amount: text(row.quantityReceived ?? row.quantityGiven), season: text(row.season), receipt: text(row.slipOrVoucherNo) }))
  ].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  return {
    farms: [...farms].sort((a, b) => (a.farmLabel || a.tagNumber).localeCompare(b.farmLabel || b.tagNumber)).map((farm) => ({
      id: farm.tagNumber, name: farm.raiserName, label: farm.farmLabel || 'Farm 1', barangay: farm.barangay, area: Number(farm.areaHa ?? farm.weightKg) || 0, variety: text(farm.variety || farm.breed), planted: text(farm.plantingDate), water: null,
      lat: near(farm.lat), lng: near(farm.lng), rsbsa: null, farmer_verified: farm.farmerVerificationStatus === 'Verified by MAO', farm_verified: farm.parcelVerificationStatus === 'Verified by MAO',
      finished: (farm.seasonalRecords || []).some((row) => row.plantingDate === farm.plantingDate && (!!row.actualHarvestDate || !['Standing Crop', 'Not recorded'].includes(String(row.productionStatus || 'Standing Crop'))))
    })),
    assistance, notices: null, reports: null
  };
}
