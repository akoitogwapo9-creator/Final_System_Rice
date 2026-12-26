import { programKind } from './assistance.ts';
import type { FarmParcel } from '../types';
import { allocate, programUnit } from './allocation.ts';
import { rankBeneficiaries, releaseDate, suggestedAmount } from './aidPriority.ts';
import type { AidSources } from './aidPriority.ts';
import type { AidRules, PriorityChange } from './aidRules.ts';
import { farmerKey, rsbsaReference } from './officeRegistry.ts';

export interface Received { key: string; name: string; barangay: string; parcel?: FarmParcel; items: { id: string; text: string; date: string; receipt: string; ledger: boolean }[]; partial: boolean; /** Units still missing under the program's rate. */ short: number }

/** Who received a program, who is next, and how far each barangay is. Every farmer counts once, whatever their number of lots. */
export function distributionBoard({ program, parcels, releases, history, claims, stock, changes, limit, now = new Date() }: AidSources & {
  program: { id: string; category: string; targetBarangay: string; defaultQuantity: string; rules?: Partial<AidRules> };
  parcels: FarmParcel[];
  stock: { category: string; unit: string; quantity: number }[];
  changes?: PriorityChange[];
  limit?: number | null;
  now?: Date;
}) {
  const active = parcels.filter((parcel) => !parcel.isArchived);
  const keys = new Map(parcels.map((parcel) => [parcel.tagNumber, farmerKey(parcel)]));
  // Older lists sometimes carry only the RSBSA number.
  const references = new Map(parcels.map((parcel) => [rsbsaReference(parcel.swineNameOrId || parcel.rsbsa_no), farmerKey(parcel)]));
  references.delete(''); references.delete('NO RSBSA');
  const unit = programUnit(program.defaultQuantity || '');
  const units = (text = '') => suggestedAmount(text, 1, unit) || 0;
  const logged = new Set(history.map((entry) => entry.id));
  const records = [
    ...releases.filter((entry) => entry.entry_type === 'Release').map((entry) => ({ id: entry.id, tag: entry.parcel_id || '', name: entry.farmer_name || '', barangay: entry.barangay || '', programId: entry.program_id,
      category: programKind(entry.category), date: releaseDate(entry.recorded_at), text: `${entry.item}, ${entry.quantity} ${entry.unit}`, receipt: entry.acknowledgment || '', ledger: true, rsbsa: '', units: entry.unit === unit ? Number(entry.quantity) : 0 })),
    ...history.map((entry) => ({ id: entry.id, tag: entry.parcelTag, name: entry.ownerName, barangay: entry.barangay, programId: entry.programId, category: entry.inputType as string, date: entry.dateGiven || '',
      text: [entry.itemGiven, entry.quantityGiven].filter(Boolean).join(', '), receipt: entry.slipOrVoucherNo || '', ledger: false, rsbsa: entry.rsbsaNo, units: units(entry.quantityGiven) })),
    ...claims.filter((claim) => claim.claimed && !logged.has(`hist::${claim.id}`)).map((claim) => ({ id: claim.id, tag: claim.parcelTag, name: claim.ownerName, barangay: claim.barangay, programId: claim.programId,
      category: (claim.inputType || 'Seedlings / Seeds') as string, date: claim.claimedAt || '', text: [claim.itemGiven || 'Assistance', claim.quantityReceived].filter(Boolean).join(', '), receipt: claim.slipOrVoucherNo || '', ledger: false, rsbsa: claim.rsbsaNo, units: units(claim.quantityReceived) }))
  ].map((record) => ({ ...record, farmer: keys.get(record.tag) || references.get(rsbsaReference(record.rsbsa)) || record.tag }));

  const ranked = rankBeneficiaries({ parcels: active, program, aid: records, changes, now });
  const known = new Map(ranked.map((row) => [row.key, row]));
  const groups = new Map<string, typeof records>();
  for (const record of records) if (record.programId === program.id) groups.set(record.farmer, [...(groups.get(record.farmer) || []), record]);
  const received = [...groups].map(([key, own]): Received => {
    const row = known.get(key);
    // An input pack has two parts. A farmer with only one part still has something to collect.
    const partial = program.category === 'Farm Input Pack' && own.every((record) => record.ledger) && new Set(own.map((record) => record.category)).size === 1;
    return { key, name: row?.parcel.raiserName || own[0].name, barangay: row?.parcel.barangay || own[0].barangay, parcel: row?.parcel, partial,
      items: own.sort((a, b) => b.date.localeCompare(a.date)).map(({ id, text, date, receipt, ledger }) => ({ id, text, date, receipt, ledger })), short: 0 };
  }).sort((a, b) => b.items[0].date.localeCompare(a.items[0].date) || a.name.localeCompare(b.name));
  const released = new Map<string, number>();
  for (const row of received) released.set(row.barangay, (released.get(row.barangay) || 0) + groups.get(row.key)!.reduce((sum, record) => sum + record.units, 0));
  const plan = allocate(ranked, { program, stock, released, limit });
  for (const row of received) {
    const line = plan.rows.find((item) => item.key === row.key), given = groups.get(row.key)!.reduce((sum, record) => sum + record.units, 0);
    if (plan.unit && line?.amount && given > 0) row.short = Math.max(0, Math.round((line.amount - given) * 100) / 100);
  }
  const next = plan.rows.filter((row) => row.status !== 'Received' && row.status !== 'Not eligible');

  return { ...plan, received, next, farmers: plan.totals.eligible, served: plan.totals.served, reach: plan.onHand === null ? null : plan.rows.filter((row) => row.status === 'Suggested').length };
}
