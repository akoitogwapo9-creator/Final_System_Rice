/** The rules the MAO can set for one program. A program without saved rules uses the defaults. */
export interface AidRules {
  /** Most units one farmer can receive. Empty means no limit. */
  maxPerFarmer: number | null;
  /** Whether a bag or kilo may be divided. */
  portions: 'whole' | 'half' | 'exact';
  /** A total farm area above this is checked by hand before anything is given. */
  checkHa: number;
  /** Farmers with more land than this cannot join. Empty means no limit. */
  maxFarmHa: number | null;
  /** Nothing is given until the MAO approves the list. The database checks this too. */
  needApproval: boolean;
  needRsbsa: boolean;
  needVerified: boolean;
  /** Assistance inside this many months counts against the priority. */
  periodMonths: number;
  /** The same input is not given again inside this many months. */
  repeatMonths: number;
  shareBy: 'farmers' | 'need' | 'none';
  /** Highest points for: waiting time, small farm, crop loss, right time, no other assistance. */
  points: number[];
}

export const DEFAULT_RULES: AidRules = { maxPerFarmer: null, portions: 'whole', checkHa: 10, maxFarmHa: null, needApproval: false, needRsbsa: false, needVerified: false, periodMonths: 12, repeatMonths: 6, shareBy: 'farmers', points: [40, 20, 15, 15, 10] };

const between = (value: unknown, low: number, high: number, fallback: number) => {
  const number = value === null || value === '' ? NaN : Number(value);
  return Number.isFinite(number) && number >= low && number <= high ? number : fallback;
};
const optional = (value: unknown) => value !== null && value !== '' && Number(value) > 0 && Number.isFinite(Number(value)) ? Number(value) : null;

/** Complete rules from whatever was saved. A value that makes no sense falls back to the default. */
export function aidRules(saved?: Partial<AidRules> | null): AidRules {
  const old = saved || {}, base = DEFAULT_RULES;
  return {
    maxPerFarmer: optional(old.maxPerFarmer),
    portions: old.portions === 'half' || old.portions === 'exact' ? old.portions : 'whole',
    checkHa: between(old.checkHa, 0.1, 10000, base.checkHa),
    maxFarmHa: optional(old.maxFarmHa),
    needApproval: old.needApproval === true, needRsbsa: old.needRsbsa === true, needVerified: old.needVerified === true,
    periodMonths: between(old.periodMonths, 1, 60, base.periodMonths), repeatMonths: between(old.repeatMonths, 1, 60, base.repeatMonths),
    shareBy: old.shareBy === 'need' || old.shareBy === 'none' ? old.shareBy : 'farmers',
    points: base.points.map((value, index) => between(old.points?.[index], 0, 100, value))
  };
}

/** Shown beside every list, so anyone can check a score by hand. Keep it in step with the scoring in aidPriority. */
export function priorityRules(points = DEFAULT_RULES.points): [string, number, string][] {
  const part = (index: number, share: number) => Math.round(points[index] * share);
  return [
    ['Time since the same assistance', points[0], `Never received ${part(0, 1)}, over 2 years ${part(0, 0.75)}, over 1 year ${part(0, 0.5)}, over 6 months ${part(0, 0.2)}`],
    ['Farm size, all lots combined', points[1], `Up to 0.5 ha ${part(1, 1)}, up to 1 ha ${part(1, 0.8)}, up to 2 ha ${part(1, 0.5)}, up to 3 ha ${part(1, 0.2)}`],
    ['Crop loss in the last 12 months', points[2], 'Recorded as damaged in the harvest log'],
    ['Right time for this input', points[3], 'Seed before planting, fertilizer while the crop is still growing leaves'],
    ['No other assistance in the last 12 months', points[4], 'Any other seed, fertilizer or cash']
  ];
}

export type ChangeAction = 'First' | 'Last' | 'Exclude' | 'Rules' | 'Verified';
/** A manual change made by an administrator. The database adds the name and time, and nobody can edit it later. */
export interface PriorityChange { id: number; program_id: string; parcel_id: string; farmer_name?: string; action: ChangeAction; reason: string; changed_by: string; changed_at: string }

/** Months that belong to a season, or null when the name does not say. */
export function seasonMonths(season = ''): [string, string] | null {
  const year = Number(season.match(/(?:19|20)\d{2}/)?.[0]);
  if (!year) return null;
  if (/\b(wet|ws)\b/i.test(season)) return [`${year}-05-01`, `${year}-11-30`];
  return /\b(dry|ds)\b/i.test(season) ? [`${year - 1}-11-01`, `${year}-05-31`] : null;
}

/** What looks wrong in the program itself. Nothing is changed for the user. */
export function programWarnings(program: { status: string; season: string; distributionDate?: string; defaultQuantity: string; category: string }, today: string) {
  const notes: string[] = [], day = program.distributionDate || '', months = seasonMonths(program.season);
  if (program.status === 'Active' && day && day < today) notes.push('The release day has passed. Set a new day or mark it as finished.');
  if (program.status === 'Upcoming' && day && day < today) notes.push('The release day has passed but it is still “Coming soon”.');
  if (day && months && (day < months[0] || day > months[1])) notes.push('The release day is outside the season written here.');
  if (program.status === 'Active' && program.category !== 'Cash / Voucher' && !/\d+(\.\d+)?\s*(bag|sack|kg|pack|l)/i.test(program.defaultQuantity)) notes.push('The amount per farmer cannot be computed. Write it like “2 bags / ha”.');
  return notes;
}
