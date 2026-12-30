import { fingerprint, makeLock, newAccessCode, codeId, sealRecord } from '../data/farmerCode';
import type { LockedRecord } from '../data/farmerCode';
import { farmerRecord } from '../data/farmerRecord';
import { farmerKey } from '../data/officeRegistry';
import type { FieldReport, ReportStep } from '../data/fieldReports';
import type { FarmParcel } from '../types';
import { loadDistribution } from './officeDistribution';
import { changeStored, dropStored, listStored, newStoredId, putStored, staffName } from './settingsStore';
import { supabaseClient } from './supabaseClient';

/** What the staff side keeps of a code: enough to update the farmer's copy, never enough to open it. */
export interface FarmerCode extends LockedRecord { row: string; farmer: string; parcel: string; pub: string; print: string; made_at: string; made_by: string }
export const loadFarmerCodes = () => listStored<FarmerCode>('farmer_code');
export const publicCodeRows = (rows: FarmerCode[]): LockedRecord[] => rows.map(({ id, lock, seal }) => ({ id, lock, seal })).sort((a, b) => a.id < b.id ? -1 : 1);

/** Everything a farmer can have received: the office ledger and the older lists. */
async function given() {
  const [ledger, reports, older] = await Promise.all([loadDistribution(true), listStored<FieldReport & { steps?: ReportStep[] }>('registry_reports'), supabaseClient.from('system_settings').select('value').in('key', ['silago_subsidy_claims', 'silago_subsidy_history'])]);
  if (older.error) throw older.error;
  return { ledger, reports, older: (older.data || []).flatMap((row) => Array.isArray(row.value) ? row.value : []) };
}
async function seal(code: FarmerCode, parcels: FarmParcel[], got: Awaited<ReturnType<typeof given>>): Promise<FarmerCode | null> {
  const farms = parcels.filter((parcel) => farmerKey(parcel) === code.farmer);
  if (!farms.length) return null;
  const record = farmerRecord(farms, got.ledger, got.older, code.farmer, got.reports), print = await fingerprint(record);
  return print === code.print ? null : { ...code, print, seal: await sealRecord(code.pub, record) };
}

let turn: Promise<unknown> = Promise.resolve();
/** One at a time, so an update never brings back a code that was just stopped. */
function inTurn<T>(work: () => Promise<T>): Promise<T> { const next = turn.catch(() => {}).then(work); turn = next; return next; }

/** Makes a code. The farmer's older code stops working. The caller puts it on the public page. */
export const makeFarmerCode = (parcel: FarmParcel, parcels: FarmParcel[]) => inTurn(async () => {
  const code = newAccessCode(), farmer = farmerKey(parcel);
  const [key, old, got, made_by] = await Promise.all([makeLock(code), loadFarmerCodes(), given(), staffName()]);
  const row = await seal({ ...key, seal: '', row: newStoredId(), farmer, parcel: parcel.tagNumber, print: '', made_at: new Date().toISOString(), made_by }, parcels, got);
  if (!row) throw new Error('This farm is no longer in the registry.');
  await putStored('farmer_code', row.row, row);
  for (const earlier of old.filter((item) => item.farmer === farmer)) await dropStored('farmer_code', earlier.row);
  return code;
});
export const stopFarmerCode = (farmer: string) => inTurn(async () => {
  for (const code of (await loadFarmerCodes()).filter((item) => item.farmer === farmer)) await dropStored('farmer_code', code.row);
});
/** Locks a newer copy for every farmer whose record changed. True when something changed. */
export const refreshFarmerCodes = (parcels: FarmParcel[]) => inTurn(async () => {
  const codes = await loadFarmerCodes();
  if (!codes.length || !parcels.length) return false;
  const got = await given(); let changed = false;
  for (const code of codes) { const next = await seal(code, parcels, got); if (next) { await changeStored<FarmerCode>('farmer_code', next.row, () => next); changed = true; } }
  return changed;
});
/** The farm of a scanned or typed code, for staff. */
export async function parcelOfCode(code: string) {
  const [id, codes] = await Promise.all([codeId(code), loadFarmerCodes()]);
  return codes.find((item) => item.id === id)?.parcel ?? null;
}
