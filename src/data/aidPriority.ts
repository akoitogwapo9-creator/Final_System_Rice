import type { FarmParcel, SubsidyCategory, SubsidyClaimRecord, SubsidyHistoryEntry } from '../types';
import type { DistributionEntry } from '../utils/officeDistribution';
import { landConflicts } from './landOverlap.ts';
import { farmerKey } from './officeRegistry.ts';
import { calculateCropGrowthStage } from './riceVarieties.ts';
import { otherRegistrations } from './samePerson.ts';

export type AidRecord = { farmer: string; category: string; date: string; programId?: string };
export type AidStatus = 'Suggested' | 'Waiting' | 'Check first' | 'Received';

export interface Beneficiary {
  key: string;
  parcel: FarmParcel;
  parcels: FarmParcel[];
  areaHa: number;
  score: number;
  status: AidStatus;
  reasons: string[];
  hold: string;
  needsVerification: boolean;
}

/** Shown to staff beside the list. Keep it in step with the scoring below. */
export const PRIORITY_RULES = [
  ['Time since the same assistance', 40, 'Never received 40, over 2 years 30, over 1 year 20, over 6 months 8'],
  ['Farm size, all lots combined', 20, 'Up to 0.5 ha 20, up to 1 ha 16, up to 2 ha 10, up to 3 ha 4'],
  ['Crop loss in the last 12 months', 15, 'Recorded as damaged in the harvest log'],
  ['Right time for this input', 15, 'Seed before planting, fertilizer while the crop is still growing leaves'],
  ['No other assistance in the last 12 months', 10, 'Any other seed, fertilizer or cash']
] as const;

const MONTH = 30.44 * 86400000;
const DAMAGED = 'Crop Failure / Damaged';

const sameInput = (a: string, b: string) => a === b ||
  (a === 'Farm Input Pack' && b !== 'Cash / Voucher') || (b === 'Farm Input Pack' && a !== 'Cash / Voucher');

const monthsAgo = (date: string, now: Date) => {
  const time = Date.parse(date);
  return Number.isFinite(time) ? Math.max(0, (now.getTime() - time) / MONTH) : null;
};

/** Repeatable draw for equal scores. The same program always gives the same order. */
function draw(text: string) {
  let hash = 2166136261;
  for (const character of text) hash = Math.imul(hash ^ character.codePointAt(0)!, 16777619);
  hash = Math.imul(hash ^ (hash >>> 15), 2246822507);
  hash = Math.imul(hash ^ (hash >>> 13), 3266489909);
  return (hash ^ (hash >>> 16)) >>> 0;
}

function growingCrop(parcel: FarmParcel, now: Date) {
  if (!parcel.plantingDate) return null;
  const record = parcel.seasonalRecords?.find((item) => item.plantingDate === parcel.plantingDate);
  if (record && record.productionStatus !== 'Standing Crop' && record.productionStatus !== 'Not recorded') return null;
  if (/harvested|post.harvest|harvest completed|damaged|crop failure/i.test(`${parcel.standingCropStage || ''} ${parcel.healthStatus || ''}`)) return null;
  const growth = calculateCropGrowthStage(parcel.plantingDate, record?.seedVariety || parcel.variety || parcel.breed, now);
  return growth.stage === 'N/A' || growth.stage === 'Scheduled' || growth.dap > growth.maturityDays + 30 ? null : growth;
}

function rightTime(category: string, parcels: FarmParcel[], now: Date) {
  const crops = parcels.map((parcel) => growingCrop(parcel, now));
  const beforePlanting = crops.some((crop) => !crop);
  const canFertilize = crops.some((crop) => crop && crop.dap <= crop.vegetativeNet + 7);
  if (category === 'Fertilizer') return canFertilize ? 'The crop is at the stage for fertilizer' : '';
  if (category === 'Seedlings / Seeds') return beforePlanting ? 'A lot is ready for planting' : '';
  if (category === 'Farm Input Pack') return beforePlanting || canFertilize ? 'The crop timing fits this input' : '';
  return '';
}

export function rankBeneficiaries({ parcels, program, aid, slots, shareByBarangay = false, now = new Date() }: {
  parcels: FarmParcel[];
  program: { id: string; category: string; targetBarangay: string };
  aid: AidRecord[];
  slots: number;
  shareByBarangay?: boolean;
  now?: Date;
}): Beneficiary[] {
  const active = parcels.filter((parcel) => !parcel.isArchived);
  const lots = new Map<string, FarmParcel[]>();
  for (const parcel of active) lots.set(farmerKey(parcel), [...(lots.get(farmerKey(parcel)) || []), parcel]);
  const received = new Map<string, AidRecord[]>();
  for (const record of aid) received.set(record.farmer, [...(received.get(record.farmer) || []), record]);

  const twins = otherRegistrations(active);
  const rows = [...lots].flatMap(([key, own]): (Beneficiary & { wait: number; order: number })[] => {
    const parcel = own.find((item) => program.targetBarangay === 'All Barangays' || item.barangay === program.targetBarangay);
    if (!parcel) return [];
    const history = received.get(key) || [];
    const reasons: string[] = [];
    let score = 0;
    let hold = '';

    const same = history.filter((record) => sameInput(record.category, program.category));
    const waits = same.map((record) => monthsAgo(record.date, now));
    const wait = !same.length ? Infinity : waits.includes(null) ? 0 : Math.min(...waits as number[]);
    if (wait === Infinity) { score += 40; reasons.push('Never received this assistance'); }
    else if (waits.includes(null)) { hold = 'Has an earlier release without a date. Check the record.'; }
    else {
      score += wait > 24 ? 30 : wait > 12 ? 20 : wait > 6 ? 8 : 0;
      reasons.push(`Last received ${wait < 1 ? 'less than a month' : `${Math.floor(wait)} months`} ago`);
      if (wait <= 6) hold = 'Received the same assistance in the last 6 months.';
    }

    // The same person under another registration already has this input.
    const twin = (twins.get(key) || []).find((item) => (received.get(farmerKey(item)) || []).some((record) => record.programId === program.id ||
      (sameInput(record.category, program.category) && (monthsAgo(record.date, now) ?? 0) <= 6)));
    if (twin && !hold) hold = `Looks like the same person as ${twin.raiserName}, ${twin.barangay}, who already received this.`;

    const areaHa = own.reduce((sum, item) => sum + Number(item.areaHa || item.weightKg || 0), 0);
    if (areaHa > 0) {
      score += areaHa <= 0.5 ? 20 : areaHa <= 1 ? 16 : areaHa <= 2 ? 10 : areaHa <= 3 ? 4 : 0;
      reasons.push(`Farms ${areaHa.toFixed(2)} ha`);
    } else reasons.push('Farm area is not recorded');

    if (own.some((item) => item.seasonalRecords?.some((record) => record.productionStatus === DAMAGED &&
      (monthsAgo(record.actualHarvestDate || record.plantingDate || record.recordedAt, now) ?? 99) <= 12))) {
      score += 15;
      reasons.push('Lost a crop in the last 12 months');
    }
    const timing = rightTime(program.category, own, now);
    if (timing) { score += 15; reasons.push(timing); }
    if (!history.some((record) => !sameInput(record.category, program.category) && (monthsAgo(record.date, now) ?? 0) <= 12)) {
      score += 10;
      if (wait !== Infinity) reasons.push('No other assistance in 12 months');
    } else reasons.push('Received other assistance in 12 months');

    return [{
      key, parcel, parcels: own, areaHa, score, reasons, hold, wait, order: draw(`${program.id}/${key}`),
      status: history.some((record) => record.programId === program.id) ? 'Received' : 'Waiting',
      needsVerification: parcel.farmerVerificationStatus !== 'Verified by MAO'
    }];
  }).sort((a, b) => b.score - a.score || (a.wait === b.wait ? 0 : b.wait - a.wait) || a.order - b.order || a.key.localeCompare(b.key));

  // Only one farmer per shared piece of land. Someone already served or ranked higher comes first.
  const cleared = new Set(rows.filter((row) => row.status === 'Received').map((row) => row.key));
  for (const row of rows) {
    if (row.status === 'Received') continue;
    const other = row.hold ? undefined : row.parcels.flatMap((parcel) => landConflicts(parcel, active)).find((item) => cleared.has(farmerKey(item)));
    if (other) row.hold = `Shares land with ${other.raiserName}. Check who cultivates it.`;
    const twin = row.hold ? undefined : (twins.get(row.key) || []).find((item) => cleared.has(farmerKey(item)));
    if (twin) row.hold = `Looks registered twice. ${twin.raiserName}, ${twin.barangay} is already in this list.`;
    if (row.hold) row.status = 'Check first';
    else cleared.add(row.key);
  }

  const open = rows.filter((row) => row.status === 'Waiting');
  let left = Math.min(Math.max(0, Math.floor(Number(slots) || 0)), open.length);
  if (shareByBarangay && left) {
    const groups = new Map<string, typeof open>();
    for (const row of open) groups.set(row.parcel.barangay, [...(groups.get(row.parcel.barangay) || []), row]);
    const shares = [...groups].map(([name, group]) => ({ name, group, exact: left * group.length / open.length }))
      .sort((a, b) => (b.exact % 1) - (a.exact % 1) || a.name.localeCompare(b.name));
    let spare = left - shares.reduce((sum, share) => sum + Math.floor(share.exact), 0);
    for (const share of shares) {
      const count = Math.floor(share.exact) + (spare-- > 0 ? 1 : 0);
      for (const row of share.group.slice(0, count)) { row.status = 'Suggested'; left--; }
    }
  }
  for (const row of open) if (left > 0 && row.status === 'Waiting') { row.status = 'Suggested'; left--; }

  const order = { Suggested: 0, Waiting: 1, 'Check first': 2, Received: 3 };
  return rows.sort((a, b) => order[a.status] - order[b.status]).map(({ wait, order: _order, ...row }) => row);
}

export interface AidCheckEntry { id: string; farmer: string; category: string; date: string; programId?: string }

/** Releases that may repeat: the same program twice, or the same input within about one season. */
export function findDuplicateAid<T extends AidCheckEntry>(entries: T[]) {
  const byFarmer = new Map<string, T[]>();
  for (const entry of entries) byFarmer.set(entry.farmer, [...(byFarmer.get(entry.farmer) || []), entry]);
  return [...byFarmer].flatMap(([farmer, own]) => {
    const left = [...own].sort((a, b) => a.date.localeCompare(b.date));
    const groups: { farmer: string; reason: 'Same program' | 'Same season'; entries: T[] }[] = [];
    while (left.length) {
      const first = left.shift()!;
      const sameProgram = left.filter((entry) => first.programId && entry.programId === first.programId && entry.category === first.category);
      const days = (entry: T) => Math.abs(Date.parse(entry.date) - Date.parse(first.date)) / 86400000;
      const repeats = left.filter((entry) => sameProgram.includes(entry) || (sameInput(entry.category, first.category) && days(entry) <= 120 &&
        !(first.programId && entry.programId === first.programId)));
      if (!repeats.length) continue;
      groups.push({ farmer, reason: sameProgram.length ? 'Same program' : 'Same season', entries: [first, ...repeats] });
      for (const entry of repeats) left.splice(left.indexOf(entry), 1);
    }
    return groups;
  });
}

/** The date of a saved time in the Philippines. */
export const releaseDate = (time?: string) => {
  const at = Date.parse(time || '');
  return Number.isFinite(at) ? new Date(at + 8 * 3600000).toISOString().slice(0, 10) : '';
};

export interface AidEntry { id: string; date: string; category: SubsidyCategory; item: string; quantity: string; receipt: string; programId?: string }
export interface AidSources { releases: DistributionEntry[]; history: SubsidyHistoryEntry[]; claims: SubsidyClaimRecord[] }

/** Everything one farmer received across linked parcels, newest first. */
export function farmerAid(parcel: FarmParcel, parcels: FarmParcel[], { releases, history, claims }: AidSources): AidEntry[] {
  const key = farmerKey(parcel);
  const tags = new Set([parcel.tagNumber, ...parcels.filter((item) => farmerKey(item) === key).map((item) => item.tagNumber)]);
  const logged = new Set(history.map((entry) => entry.id));
  return [
    ...releases.filter((entry) => entry.entry_type === 'Release' && tags.has(entry.parcel_id || '')).map((entry): AidEntry => ({
      id: entry.id, date: releaseDate(entry.recorded_at), category: entry.category === 'Seed' ? 'Seedlings / Seeds' : 'Fertilizer',
      item: entry.item, quantity: `${entry.quantity} ${entry.unit}`, receipt: entry.acknowledgment || '', programId: entry.program_id
    })),
    ...history.filter((entry) => tags.has(entry.parcelTag)).map((entry): AidEntry => ({
      id: entry.id, date: entry.dateGiven || '', category: entry.inputType, item: entry.itemGiven, quantity: entry.quantityGiven,
      receipt: entry.slipOrVoucherNo || '', programId: entry.programId
    })),
    ...claims.filter((claim) => claim.claimed && tags.has(claim.parcelTag) && !logged.has(`hist::${claim.id}`)).map((claim): AidEntry => ({
      id: claim.id, date: claim.claimedAt || '', category: claim.inputType || 'Seedlings / Seeds', item: claim.itemGiven || 'Assistance',
      quantity: claim.quantityReceived || '', receipt: claim.slipOrVoucherNo || '', programId: claim.programId
    }))
  ].sort((a, b) => b.date.localeCompare(a.date));
}

/** "Dry Season (DS) 2027" and "Dry Season (DS) 2027 (Dec 2026 – May 2027)" are the same season. The database uses the same rule. */
export function seasonKey(value = '') {
  const kind = /\b(wet|ws)\b/i.test(value) ? 'wet' : /\b(dry|ds)\b/i.test(value) ? 'dry' : '';
  const year = value.match(/.*((?:19|20)\d{2})/)?.[1];
  return kind && year ? kind + year : value.trim().toLowerCase();
}

/** The program's usual quantity in the unit of the stock item, or null when the units differ. */
export function suggestedAmount(rate: string, areaHa: number, unit: string): number | null {
  const match = rate.match(/(\d+(?:\.\d+)?)\s*(bag|sack|kg|pack|l)[a-z]*\s*(\/\s*ha|per\s+ha)?/i);
  if (!match) return null;
  const found = match[2].toLowerCase() === 'sack' ? 'bag' : match[2].toLowerCase();
  if (found !== unit.toLowerCase()) return null;
  if (!match[3]) return Number(match[1]);
  return areaHa > 0 ? Math.max(0.5, Math.round(Number(match[1]) * areaHa * 2) / 2) : null;
}

/** Finds people by name in any word order, so "juan cruz" matches "CRUZ, JUAN". */
export function matchesWords(text: string, query: string) {
  const target = text.toLowerCase();
  return query.toLowerCase().split(/[\s,]+/).filter(Boolean).every((word) => target.includes(word));
}