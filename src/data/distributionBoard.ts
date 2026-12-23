import type { FarmParcel } from '../types';
import { rankBeneficiaries, releaseDate, suggestedAmount } from './aidPriority.ts';
import type { AidSources, Beneficiary } from './aidPriority.ts';
import { farmerKey } from './officeRegistry.ts';

export interface Received { key: string; name: string; barangay: string; parcel?: FarmParcel; items: { id: string; text: string; date: string; receipt: string; ledger: boolean }[]; partial: boolean }
export interface BarangayShare { name: string; farmers: number; received: number }

/** Who received a program, who is next, and how far each barangay is. Every farmer counts once, whatever their number of lots. */
export function distributionBoard({ program, parcels, releases, history, claims, stock, now = new Date() }: AidSources & {
  program: { id: string; category: string; targetBarangay: string; defaultQuantity: string };
  parcels: FarmParcel[];
  stock: { category: string; unit: string; quantity: number }[];
  now?: Date;
}) {
  const active = parcels.filter((parcel) => !parcel.isArchived);
  const keys = new Map(parcels.map((parcel) => [parcel.tagNumber, farmerKey(parcel)]));
  const logged = new Set(history.map((entry) => entry.id));
  const records = [
    ...releases.filter((entry) => entry.entry_type === 'Release').map((entry) => ({ id: entry.id, tag: entry.parcel_id || '', name: entry.farmer_name || '', barangay: entry.barangay || '', programId: entry.program_id,
      category: entry.category === 'Seed' ? 'Seedlings / Seeds' : 'Fertilizer', date: releaseDate(entry.recorded_at), text: `${entry.item}, ${entry.quantity} ${entry.unit}`, receipt: entry.acknowledgment || '', ledger: true })),
    ...history.map((entry) => ({ id: entry.id, tag: entry.parcelTag, name: entry.ownerName, barangay: entry.barangay, programId: entry.programId, category: entry.inputType as string, date: entry.dateGiven || '',
      text: [entry.itemGiven, entry.quantityGiven].filter(Boolean).join(', '), receipt: entry.slipOrVoucherNo || '', ledger: false })),
    ...claims.filter((claim) => claim.claimed && !logged.has(`hist::${claim.id}`)).map((claim) => ({ id: claim.id, tag: claim.parcelTag, name: claim.ownerName, barangay: claim.barangay, programId: claim.programId,
      category: (claim.inputType || 'Seedlings / Seeds') as string, date: claim.claimedAt || '', text: [claim.itemGiven || 'Assistance', claim.quantityReceived].filter(Boolean).join(', '), receipt: claim.slipOrVoucherNo || '', ledger: false }))
  ].map((record) => ({ ...record, farmer: keys.get(record.tag) || record.tag }));

  const ranked = rankBeneficiaries({ parcels: active, program, aid: records, slots: 0, now });
  const known = new Map(ranked.map((row) => [row.key, row]));
  const groups = new Map<string, typeof records>();
  for (const record of records) if (record.programId === program.id) groups.set(record.farmer, [...(groups.get(record.farmer) || []), record]);
  const received = [...groups].map(([key, own]): Received => {
    const row = known.get(key);
    // An input pack has two parts. A farmer with only one part still has something to collect.
    const partial = program.category === 'Farm Input Pack' && own.every((record) => record.ledger) && new Set(own.map((record) => record.category)).size === 1;
    return { key, name: row?.parcel.raiserName || own[0].name, barangay: row?.parcel.barangay || own[0].barangay, parcel: row?.parcel, partial,
      items: own.sort((a, b) => b.date.localeCompare(a.date)).map(({ id, text, date, receipt, ledger }) => ({ id, text, date, receipt, ledger })) };
  }).sort((a, b) => b.items[0].date.localeCompare(a.items[0].date) || a.name.localeCompare(b.name));
  const next = ranked.filter((row) => row.status !== 'Received');

  const shares = new Map<string, BarangayShare>();
  for (const row of ranked) {
    const share = shares.get(row.parcel.barangay) || { name: row.parcel.barangay, farmers: 0, received: 0 };
    share.farmers++;
    if (row.status === 'Received') share.received++;
    shares.set(share.name, share);
  }
  return { received, next, farmers: ranked.length, served: ranked.length - next.length, barangays: [...shares.values()].sort((a, b) => a.name.localeCompare(b.name)), reach: stockReach(program, next, stock) };
}

/** How many waiting farmers the stock covers in order. Null when the program rate and the stock unit cannot be compared. */
function stockReach(program: { category: string; defaultQuantity: string }, next: Beneficiary[], stock: { category: string; unit: string; quantity: number }[]) {
  const category = program.category === 'Fertilizer' ? 'Fertilizer' : program.category === 'Seedlings / Seeds' ? 'Seed' : '';
  const unit = category && stock.find((item) => item.category === category && suggestedAmount(program.defaultQuantity, 1, item.unit) !== null)?.unit;
  if (!unit) return null;
  let left = stock.filter((item) => item.category === category && item.unit === unit).reduce((sum, item) => sum + Math.max(0, Number(item.quantity)), 0);
  let count = 0;
  for (const row of next.filter((item) => item.status === 'Waiting')) {
    const amount = suggestedAmount(program.defaultQuantity, Number(row.parcel.areaHa || row.parcel.weightKg || 0), unit);
    if (amount === null) return null;
    if (amount > left) break;
    left -= amount;
    count++;
  }
  return count;
}
