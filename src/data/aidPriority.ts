import { programKind } from './assistance.ts';
import type { FarmParcel, SubsidyCategory, SubsidyClaimRecord, SubsidyHistoryEntry } from '../types';
import type { DistributionEntry } from '../utils/officeDistribution';
import { aidRules } from './aidRules.ts';
import type { AidRules, PriorityChange } from './aidRules.ts';
import { landConflicts } from './landOverlap.ts';
import { farmerKey, rsbsaReference } from './officeRegistry.ts';
import { calculateCropGrowthStage } from './riceVarieties.ts';
import { otherRegistrations } from './samePerson.ts';

export type AidRecord = { farmer: string; category: string; date: string; programId?: string };
export type AidStatus = 'Suggested' | 'Waiting' | 'Check first' | 'Received' | 'Not eligible';
export type AidLevel = 'High' | 'Medium' | 'Low' | 'For verification' | 'Ineligible';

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
  level: AidLevel;
  /** Nothing can be saved for this farmer until the problem is settled. */
  stop: boolean;
  /** Only the lots inside the program's barangay. The amount is based on these. */
  eligibleHa: number;
  /** Everything received before, from any program. */
  before: number;
  lastDate: string;
  /** The farmer's number in the draw. The lower number goes first when everything else is equal. */
  draw: number;
  change?: PriorityChange;
  verified?: PriorityChange;
}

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

/** Everyone the program covers, in order. Amounts and the stock are added in allocation.ts. */
export function rankBeneficiaries({ parcels, program, aid, changes = [], now = new Date() }: {
  parcels: FarmParcel[];
  program: { id: string; category: string; targetBarangay: string; defaultQuantity?: string; rules?: Partial<AidRules> };
  aid: AidRecord[];
  changes?: PriorityChange[];
  now?: Date;
}): Beneficiary[] {
  const rules = aidRules(program.rules);
  const active = parcels.filter((parcel) => !parcel.isArchived);
  const lots = new Map<string, FarmParcel[]>();
  for (const parcel of active) lots.set(farmerKey(parcel), [...(lots.get(farmerKey(parcel)) || []), parcel]);
  const received = new Map<string, AidRecord[]>();
  for (const record of aid) received.set(record.farmer, [...(received.get(record.farmer) || []), record]);
  // The newest change wins. A completed check stays, whatever happens to the place in the list.
  const byTag = new Map(parcels.map((parcel) => [parcel.tagNumber, farmerKey(parcel)]));
  const moved = new Map<string, PriorityChange>(), checked = new Map<string, PriorityChange>();
  for (const change of [...changes].filter((item) => item.program_id === program.id).sort((a, b) => a.id - b.id)) {
    const key = byTag.get(change.parcel_id);
    if (key) (change.action === 'Verified' ? checked : moved).set(key, change);
  }
  const perHa = /\/\s*ha|per\s+ha/i.test(program.defaultQuantity || '');

  const twins = otherRegistrations(active);
  const rows = [...lots].flatMap(([key, own]): (Beneficiary & { wait: number; repeat: boolean })[] => {
    const inside = own.filter((item) => program.targetBarangay === 'All Barangays' || item.barangay === program.targetBarangay);
    const parcel = inside[0];
    if (!parcel) return [];
    const history = received.get(key) || [];
    const reasons: string[] = [];
    let score = 0;
    let hold = '';
    let stop = false;
    let repeat = false;
    const change = moved.get(key)?.action === 'Rules' ? undefined : moved.get(key);
    const verified = checked.get(key);
    const check = (text: string, blocks = false) => { if (!hold && !verified) { hold = text; stop = blocks; } };

    const same = history.filter((record) => sameInput(record.category, program.category));
    const waits = same.map((record) => monthsAgo(record.date, now));
    const wait = !same.length ? Infinity : waits.includes(null) ? 0 : Math.min(...waits as number[]);
    if (wait === Infinity) { score += rules.points[0]; reasons.push('Never received this assistance'); }
    else if (waits.includes(null)) check('Has an earlier release without a date. Check the record.');
    else {
      score += rules.points[0] * (wait > 24 ? 0.75 : wait > 12 ? 0.5 : wait > 6 ? 0.2 : 0);
      reasons.push(`Last received ${wait < 1 ? 'less than a month' : `${Math.floor(wait)} months`} ago`);
      if (wait <= rules.repeatMonths) { hold = `Received the same assistance in the last ${rules.repeatMonths} months.`; repeat = true; }
    }

    // The same person under another registration already has this input.
    const twin = (twins.get(key) || []).find((item) => (received.get(farmerKey(item)) || []).some((record) => record.programId === program.id ||
      (sameInput(record.category, program.category) && (monthsAgo(record.date, now) ?? 0) <= rules.repeatMonths)));
    if (twin) check(`Looks like the same person as ${twin.raiserName}, ${twin.barangay}, who already received this.`);

    const size = (list: FarmParcel[]) => list.reduce((sum, item) => sum + Number(item.areaHa || item.weightKg || 0), 0);
    const areaHa = size(own), eligibleHa = size(inside);
    if (areaHa > 0) {
      score += rules.points[1] * (areaHa <= 0.5 ? 1 : areaHa <= 1 ? 0.8 : areaHa <= 2 ? 0.5 : areaHa <= 3 ? 0.2 : 0);
      reasons.push(`Farms ${areaHa.toFixed(2)} ha`);
    } else reasons.push('Farm area is not recorded');
    if (areaHa > rules.checkHa) check(`The farm area of ${areaHa.toFixed(2)} ha is unusually large. Measure or confirm it first.`, true);
    if (!(eligibleHa > 0)) { if (perHa) { hold = 'The farm area is not recorded. Add it in Rice Farm Records first.'; stop = true; } else check('The farm area is not recorded.'); }
    if (rules.needVerified && parcel.farmerVerificationStatus !== 'Verified by MAO') check('The registration is not yet verified by the MAO.', true);

    if (own.some((item) => item.seasonalRecords?.some((record) => record.productionStatus === DAMAGED &&
      (monthsAgo(record.actualHarvestDate || record.plantingDate || record.recordedAt, now) ?? 99) <= 12))) {
      score += rules.points[2];
      reasons.push('Lost a crop in the last 12 months');
    }
    const timing = rightTime(program.category, own, now);
    if (timing) { score += rules.points[3]; reasons.push(timing); }
    if (!history.some((record) => !sameInput(record.category, program.category) && (monthsAgo(record.date, now) ?? 0) <= 12)) {
      score += rules.points[4];
      if (wait !== Infinity) reasons.push('No other assistance in 12 months');
    } else reasons.push('Received other assistance in 12 months');

    const lately = history.filter((record) => (monthsAgo(record.date, now) ?? 0) <= rules.periodMonths);
    const barred = own.some((item) => item.farmerVerificationStatus === 'Rejected') ? 'The MAO rejected this registration.' : change?.action === 'Exclude' ? `Taken off this list by ${change.changed_by}: ${change.reason}` :
      rules.maxFarmHa && areaHa > rules.maxFarmHa ? `Farms more than ${rules.maxFarmHa} ha, the limit of this program.` :
      rules.needRsbsa && !own.some((item) => { const reference = rsbsaReference(item.swineNameOrId || item.rsbsa_no); return reference && reference !== 'NO RSBSA'; }) ? 'Has no RSBSA number, which this program needs.' : '';
    if (barred) { hold = barred; stop = true; }
    const done = history.some((record) => record.programId === program.id);
    const level: AidLevel = done ? 'Low' : barred ? 'Ineligible' : hold && !repeat ? 'For verification' :
      lately.some((record) => sameInput(record.category, program.category)) || lately.length > 2 ? 'Low' : lately.length ? 'Medium' : 'High';

    return [{
      key, parcel, parcels: own, areaHa, eligibleHa, score: Math.round(score), reasons, hold, stop, wait, repeat, level, change, verified,
      before: history.length, lastDate: history.map((record) => record.date || '').sort().at(-1) || '', draw: draw(`${program.id}/${key}`),
      status: done ? 'Received' : barred ? 'Not eligible' : 'Waiting',
      needsVerification: parcel.farmerVerificationStatus !== 'Verified by MAO'
    }];
  });
  // Level first, then points, longest wait, fewest releases, and last the draw. The name is never used.
  const place = (row: Beneficiary) => row.change?.action === 'First' ? -1 : row.change?.action === 'Last' ? 1 : 0;
  const levels: AidLevel[] = ['High', 'Medium', 'Low', 'For verification', 'Ineligible'];
  rows.sort((a, b) => place(a) - place(b) || levels.indexOf(a.level) - levels.indexOf(b.level) || b.score - a.score ||
    (a.wait === b.wait ? 0 : b.wait - a.wait) || a.before - b.before || a.draw - b.draw || a.key.localeCompare(b.key));

  // Only one farmer per shared piece of land. Someone already served or ranked higher comes first.
  const cleared = new Set(rows.filter((row) => row.status === 'Received').map((row) => row.key));
  for (const row of rows) {
    if (row.status !== 'Waiting') continue;
    const free = !row.hold && !row.verified;
    const other = free ? row.parcels.flatMap((parcel) => landConflicts(parcel, active)).find((item) => cleared.has(farmerKey(item))) : undefined;
    if (other) row.hold = `Shares land with ${other.raiserName}. Check who cultivates it.`;
    const twin = free && !row.hold ? (twins.get(row.key) || []).find((item) => cleared.has(farmerKey(item))) : undefined;
    if (twin) row.hold = `Looks registered twice. ${twin.raiserName}, ${twin.barangay} is already in this list.`;
    if (other || twin) row.level = 'For verification';
    if (row.hold) row.status = 'Check first';
    else cleared.add(row.key);
  }
  return rows.sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]).map(({ wait, repeat, ...row }) => row);
}
export const STATUS_ORDER: Record<AidStatus, number> = { Suggested: 0, Waiting: 1, 'Check first': 2, Received: 3, 'Not eligible': 4 };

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

/** A saved day in words, such as Dec 27, 2026. Anything else is shown as it was written. */
export const dayText = (day?: string) => /^\d{4}-\d{2}-\d{2}$/.test(day || '') && Number.isFinite(Date.parse(day!)) ? new Date(day + 'T00:00:00Z').toLocaleDateString('en-US', { dateStyle: 'medium', timeZone: 'UTC' }) : day || '';

export interface AidEntry { id: string; date: string; category: SubsidyCategory; item: string; quantity: string; receipt: string; programId?: string }
export interface AidSources { releases: DistributionEntry[]; history: SubsidyHistoryEntry[]; claims: SubsidyClaimRecord[] }

/** Everything one farmer received across linked parcels, newest first. */
export function farmerAid(parcel: FarmParcel, parcels: FarmParcel[], { releases, history, claims }: AidSources): AidEntry[] {
  const key = farmerKey(parcel);
  const tags = new Set([parcel.tagNumber, ...parcels.filter((item) => farmerKey(item) === key).map((item) => item.tagNumber)]);
  const logged = new Set(history.map((entry) => entry.id));
  return [
    ...releases.filter((entry) => entry.entry_type === 'Release' && tags.has(entry.parcel_id || '')).map((entry): AidEntry => ({
      id: entry.id, date: releaseDate(entry.recorded_at), category: programKind(entry.category),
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

/** What one farmer gets, in the unit of the stock item, or null when the units differ. The database checks releases with the same rule. */
export function suggestedAmount(rate: string, areaHa: number, unit: string, rules: { portions?: AidRules['portions']; maxPerFarmer?: number | null } = {}): number | null {
  const match = rate.match(/(\d+(?:\.\d+)?)\s*(bag|sack|kg|pack|l)[a-z]*\s*(\/\s*ha|per\s+ha)?/i);
  if (!match) return null;
  const found = match[2].toLowerCase() === 'sack' ? 'bag' : match[2].toLowerCase();
  if (found !== unit.toLowerCase()) return null;
  const cap = (value: number) => rules.maxPerFarmer ? Math.min(value, rules.maxPerFarmer) : value;
  if (!match[3]) return cap(Number(match[1]));
  if (!(areaHa > 0)) return null;
  const parts = rules.portions === 'whole' ? 1 : rules.portions === 'exact' ? 100 : 2;
  return cap(Math.max(1 / parts, Math.round(Number(match[1]) * areaHa * parts + 1e-9) / parts));
}

/** Finds people by name in any word order, so "juan cruz" matches "CRUZ, JUAN". */
export function matchesWords(text: string, query: string) {
  const target = text.toLowerCase();
  return query.toLowerCase().split(/[\s,]+/).filter(Boolean).every((word) => target.includes(word));
}