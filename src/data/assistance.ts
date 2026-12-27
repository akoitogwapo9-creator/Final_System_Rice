/** Agricultural Assistance: seed, fertilizer and pesticide. The database decides; these helpers only explain and count. */
export type AidCategory = 'Seed' | 'Fertilizer' | 'Pesticide';
export type AidUnit = 'kg' | 'bag' | 'pack' | 'L' | 'bottle';
export type AidStatus = 'Unclaimed' | 'Waiting for Stock' | 'Pending Verification' | 'Reserved' | 'Ready to Claim' | 'Partially Claimed' | 'Fully Claimed' | 'Ineligible';
export type ProgramStatus = 'Draft' | 'Pending Review' | 'Approved' | 'Active' | 'Temporarily Out of Stock' | 'Completed' | 'Closed' | 'Cancelled';
export const AID_CATEGORIES: AidCategory[] = ['Seed', 'Fertilizer', 'Pesticide'];
export const AID_UNITS: AidUnit[] = ['kg', 'bag', 'pack', 'L', 'bottle'];
export const AID_STATUSES: AidStatus[] = ['Ready to Claim', 'Reserved', 'Unclaimed', 'Partially Claimed', 'Waiting for Stock', 'Pending Verification', 'Fully Claimed', 'Ineligible'];
/** The statuses the office may choose by hand after a program started. The steps before that have their own buttons. */
export const STARTED_STATUSES: ProgramStatus[] = ['Active', 'Temporarily Out of Stock', 'Completed', 'Closed'];
export const programLabel = (status: ProgramStatus, rejected = '') => status === 'Active' ? 'Ongoing' : status === 'Draft' && rejected ? 'Rejected' : status;
export const partlyReleased = (line: Pick<AidLine, 'received' | 'remaining'>) => line.received > 0 && line.remaining > 0;

export interface AidLine {
  id: string; item: string; generic: string; category: AidCategory; unit: AidUnit; farmer_key: string; parcel: string; name: string; barangay: string;
  area: number | null; recommended: number; adjusted: string; approved: number; received: number; remaining: number; calculation: string; requested_at: string; last_release: string | null;
  place: number | null; reserved: number | null; claim_until: string | null; hold: string | null; can_give: number; status: AidStatus; reason: string;
}
export interface AidItem {
  id: string; program_id: string; generic: string; category: AidCategory; unit: AidUnit; basis: 'Per hectare' | 'Per farmer' | 'Assessment';
  rate: number | null; min_qty: number | null; max_qty: number | null; step: number; rounding: 'Down' | 'Nearest' | 'Up'; assessment_days: number | null;
  listed: number; approved: number; released: number; usable: number; reserved: number;
}
export interface AidProgram { id: string; title: string; season: string; day: string | null; cycle_id: string | null; cycle: string | null; status: ProgramStatus; barangay: string; starts_on: string | null; ends_on: string | null; approval_ref: string; approved_by: string | null; reject_note: string; description: string; repeat_note: string; cash: boolean; people: number; served: number; items: AidItem[] }
export interface AidProduct { id: string; item: string; category: AidCategory; generic: string; kind: string | null; formulation: string | null; active_ingredient: string | null; target: string | null; label_note: string | null; fpa_no: string | null; fpa_valid_until: string | null; source_note: string | null; status: 'Not needed' | 'Pending Verification' | 'Verified' | 'Rejected' | 'Recalled'; verified_by: string | null; verified_at: string | null }
export interface AidBatch { id: string; product_id: string; item: string; category: AidCategory; generic: string; unit: AidUnit; batch_no: string; brand: string | null; supplier: string | null; received_on: string | null; expires_on: string | null; received: number; physical: number; unusable: number; recalled: boolean; note: string; ok: boolean; given: number }
export interface AidPool { generic: string; category: AidCategory; unit: AidUnit; physical: number; usable: number; reserved: number }
export interface AidOverview { cycles: { id: string; name: string; season_key: string; round: number }[]; programs: AidProgram[]; products: AidProduct[]; batches: AidBatch[]; pools: AidPool[] }
export interface AidCandidate { farmer_key: string; parcel_id: string; farmer_name: string; barangay: string; area: number | null; amount: number | null; calculation: string; problem: string | null; hold: string | null; received: number; listed: boolean; before: string | null }

/** The name older records use for each kind of input. */
export const programKind = (category: string) => category === 'Seed' ? 'Seedlings / Seeds' as const : category === 'Pesticide' ? 'Pesticide' as const : 'Fertilizer' as const;
export const amountText = (quantity: number | null | undefined, unit: string) => { const value = Number(quantity || 0); return `${value} ${['bag', 'pack', 'bottle'].includes(unit) && value !== 1 ? unit + 's' : unit}`; };
export const manilaToday = (now = Date.now()) => new Date(now + 8 * 3600000).toISOString().slice(0, 10);

/** The database answers in capitals. On screen the same words are written as a normal sentence. */
export const calm = (text: string) => text.replace(/^[A-Z][A-Z ]{6,}(?=[.:])/, (words) => words[0] + words.slice(1).toLowerCase());

/** Four plain answers on screen. The exact status and its reason stay in the record, the exports and under the answer. */
export type AidAnswer = 'Can receive now' | 'Waiting' | 'Fully released' | 'Cannot receive';
export const AID_ANSWERS: AidAnswer[] = ['Can receive now', 'Waiting', 'Fully released', 'Cannot receive'];
export const answerOf = (line: AidLine): AidAnswer => line.status === 'Fully Claimed' ? 'Fully released' : line.status === 'Ineligible' || line.status === 'Pending Verification' ? 'Cannot receive' : line.can_give > 0 ? 'Can receive now' : 'Waiting';
/** Green can receive or finished, amber waiting, red not allowed, gray to be checked. The words always show too. */
export const answerTone = (line: AidLine) => ({ 'Can receive now': 'bg-emerald-100 text-emerald-950', 'Fully released': 'bg-white text-emerald-900 border border-emerald-300', Waiting: 'bg-amber-100 text-amber-950', 'Cannot receive': line.status === 'Ineligible' ? 'bg-red-100 text-red-900' : 'bg-slate-200 text-slate-900' })[answerOf(line)];

/** People, each counted once: anyone who can receive something today, else still waiting, else stopped, else finished. */
export function peopleTotals(lines: AidLine[]) {
  const people = new Map<string, AidAnswer>(), rank: AidAnswer[] = ['Fully released', 'Cannot receive', 'Waiting', 'Can receive now'];
  for (const line of lines) { const answer = answerOf(line), old = people.get(line.farmer_key); if (!old || rank.indexOf(answer) > rank.indexOf(old)) people.set(line.farmer_key, answer); }
  const count = (answer: AidAnswer) => [...people.values()].filter((value) => value === answer).length;
  return { farmers: people.size, ready: count('Can receive now'), waiting: count('Waiting'), finished: count('Fully released'), stopped: count('Cannot receive') };
}

/** The one thing to do next in a program. */
export type NextStep = { do: 'approve'; item: AidItem } | { do: 'send' | 'review' | 'start' | 'check' | 'edit' | 'give' | 'stock' | 'finish' | 'none' };
export function nextStep(program: AidProgram, lines: AidLine[]): NextStep {
  if (['Completed', 'Closed', 'Cancelled'].includes(program.status)) return { do: 'none' };
  if (program.status === 'Pending Review') return { do: 'review' };
  if (program.status === 'Approved') return { do: 'start' };
  const item = program.items.find((entry) => entry.category !== 'Pesticide' && !entry.listed);
  if (item) return { do: 'approve', item };
  if (program.status === 'Draft') return { do: 'send' };
  if (program.status !== 'Active') return { do: 'edit' };
  if (lines.some((line) => line.can_give > 0)) return { do: 'give' };
  if (lines.some((line) => line.hold && line.status === 'Pending Verification')) return { do: 'check' };
  if (lines.some((line) => line.status === 'Waiting for Stock' || line.status === 'Partially Claimed')) return { do: 'stock' };
  return { do: lines.length && lines.every((line) => line.status === 'Fully Claimed') ? 'finish' : 'none' };
}

/** Reserved farmers first, then everyone who can receive today, then those who wait, then those who are done. The order inside each group stays. */
export const forToday = (lines: AidLine[]) => { const group = (line: AidLine) => line.can_give > 0 ? line.reserved !== null ? 0 : 1 : line.remaining > 0 ? 2 : 3; return [...lines].sort((a, b) => group(a) - group(b)); };

/** Counts for the cards. Each farmer and item is one entitlement, so an item received never hides another one still owed. */
export function aidTotals(lines: AidLine[]) {
  const valid = lines.filter((line) => line.status !== 'Ineligible');
  const count = (test: (line: AidLine) => boolean) => valid.filter(test).length;
  const full = count((line) => line.status === 'Fully Claimed');
  return { eligible: valid.length, full, partial: count((line) => line.received > 0 && line.remaining > 0), unserved: count((line) => line.received === 0), waiting: count((line) => line.remaining > 0 && line.status === 'Waiting for Stock' || line.status === 'Partially Claimed' && line.can_give <= 0),
    reserved: count((line) => line.reserved !== null && line.remaining > 0), percent: valid.length ? Math.round(full / valid.length * 100) : 0 };
}

export interface ItemDraft { generic: string; category: AidCategory; unit: AidUnit; basis: AidItem['basis']; rate: string; min: string; max: string; step: string; rounding: AidItem['rounding']; days: string; listed?: number }
export const emptyItem = (category: AidCategory = 'Seed'): ItemDraft => ({ generic: '', category, unit: category === 'Pesticide' ? 'bottle' : 'bag', basis: category === 'Pesticide' ? 'Assessment' : 'Per hectare', rate: '', min: '', max: '', step: '1', rounding: 'Down', days: '' });
export const itemDraft = (item: AidItem): ItemDraft => ({ generic: item.generic, category: item.category, unit: item.unit, basis: item.basis, rate: item.rate === null ? '' : String(item.rate), min: item.min_qty === null ? '' : String(item.min_qty), max: item.max_qty === null ? '' : String(item.max_qty), step: String(item.step), rounding: item.rounding, days: item.assessment_days === null ? '' : String(item.assessment_days), listed: item.listed });
/** What is still missing in an item, in plain words. Empty when it can be saved. */
export function itemProblem(item: ItemDraft): string {
  const positive = (value: string) => Number(value) > 0 && Number.isFinite(Number(value)), name = item.generic.trim();
  if (!name) return 'Write the name of each item.';
  if (!positive(item.step)) return `Write the smallest amount given for ${name}.`;
  if (item.category === 'Pesticide') return !positive(item.max) ? `Write the most ${name} one farmer can get, from the MAO.` : !(Number.isInteger(Number(item.days)) && Number(item.days) >= 1 && Number(item.days) <= 365) ? `Write how many days an assessment for ${name} stays valid.` : '';
  if (!positive(item.rate)) return `Write the approved rate of ${name}, from the MAO.`;
  if (item.max && !positive(item.max) || item.min && !(Number(item.min) >= 0)) return `Check the least and the most for ${name}.`;
  return item.max && item.min && Number(item.max) < Number(item.min) ? `The most for ${name} is less than the least.` : '';
}
export const itemPayload = (item: ItemDraft) => ({ generic: item.generic.trim(), category: item.category, unit: item.unit, basis: item.category === 'Pesticide' ? 'Assessment' : item.basis, rate: item.category === 'Pesticide' ? null : Number(item.rate), min: item.min ? Number(item.min) : null, max: item.max ? Number(item.max) : null, step: Number(item.step), rounding: item.rounding, days: item.category === 'Pesticide' ? Number(item.days) : null });
export const rateText = (item: Pick<AidItem, 'basis' | 'rate' | 'unit' | 'max_qty' | 'assessment_days'>) => (item.basis === 'Assessment' ? `Set by the technician, visit valid for ${item.assessment_days} days` : `${amountText(item.rate, item.unit)} ${item.basis === 'Per hectare' ? 'per hectare' : 'for each farmer'}`) + (item.max_qty ? `, at most ${amountText(item.max_qty, item.unit)}` : '');
export function batchState(batch: AidBatch, product?: AidProduct, today = manilaToday()) {
  if (batch.physical <= 0) return 'Empty';
  if (batch.recalled) return 'Recalled';
  if (batch.expires_on && batch.expires_on < today) return 'Expired';
  if (batch.category === 'Pesticide' && product?.status !== 'Verified') return product?.status || 'Pending Verification';
  if (batch.category === 'Pesticide' && (product?.fpa_valid_until || '') < today) return 'FPA registration ended';
  if (batch.category === 'Pesticide' && !batch.expires_on) return 'No expiry date';
  return batch.unusable >= batch.physical ? 'In quarantine' : batch.unusable > 0 ? 'Partly in quarantine' : 'Can be given';
}

/** Approved, released and remaining for each item over the chosen programs. Plans that are not approved are not counted. */
export function itemTotals(programs: AidProgram[]) {
  const totals = new Map<string, { generic: string; category: AidCategory; unit: AidUnit; approved: number; released: number; left: number; available: number }>();
  for (const program of programs) for (const item of program.items) {
    if (['Draft', 'Pending Review', 'Cancelled'].includes(program.status)) { if (program.status !== 'Cancelled' || !Number(item.released)) continue; }
    const key = [item.category, item.generic, item.unit].join('/'), row = totals.get(key) || { generic: item.generic, category: item.category, unit: item.unit, approved: 0, released: 0, left: 0, available: Number(item.usable) };
    const open = ['Approved', 'Active', 'Temporarily Out of Stock'].includes(program.status);
    row.approved += Number(item.approved); row.released += Number(item.released); if (open) row.left += Number(item.approved) - Number(item.released);
    totals.set(key, row);
  }
  return [...totals.values()].sort((a, b) => AID_CATEGORIES.indexOf(a.category) - AID_CATEGORIES.indexOf(b.category) || a.generic.localeCompare(b.generic));
}
