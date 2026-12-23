/** Parts of the public landing page that the Central Admin controls in Settings. */
export const LANDING_SECTIONS = [
  ['programs', 'Open assistance programs'],
  ['advice', 'Seed, fertilizer and pest advice'],
  ['totals', 'Farmer, lot and hectare totals'],
  ['weather', 'Farm weather'],
  ['harvest', 'Harvest date estimate'],
  ['progress', 'How many farmers have received'],
  ['assistance', 'How to get seed and fertilizer'],
  ['about', 'Information cards']
] as const;

export type LandingSection = typeof LANDING_SECTIONS[number][0];
export type LandingSections = Partial<Record<LandingSection, boolean>>;
export interface LandingStep { title: string; body: string }

/** A section stays visible until the office turns it off. */
export const showsSection = (sections: LandingSections | undefined, id: LandingSection) => sections?.[id] !== false;

export const DEFAULT_ASSISTANCE_INTRO = 'Supplies are limited. The office reviews every registered farmer with the same rules, so please keep your record up to date.';
export const DEFAULT_ASSISTANCE_STEPS: LandingStep[] = [
  { title: 'Check your registration', body: 'Ask your LFT if your name, farm lots and area are correct in the rice registry.' },
  { title: 'Watch for the schedule', body: 'Dates and places are posted under Updates for farmers and by your barangay.' },
  { title: 'Claim and sign', body: 'Bring a valid ID and your RSBSA number. Sign the receipt only after you get your items.' }
];
export const DEFAULT_PRIORITY_NOTE = 'Farmers who have not received the same help, who have small farms, or who recently lost a crop are considered first. Those already served wait so others get a turn. The Municipal Agriculture Office makes the final decision.';

const text = (value: unknown, limit: number) => typeof value === 'string' ? value.trim().slice(0, limit) : '';

export function landingSteps(value: unknown): LandingStep[] {
  if (!Array.isArray(value)) return DEFAULT_ASSISTANCE_STEPS;
  const steps = value.map((item) => ({ title: text(item?.title, 80), body: text(item?.body, 300) })).filter((step) => step.title);
  return steps.length ? steps.slice(0, 6) : DEFAULT_ASSISTANCE_STEPS;
}

export interface PublicProgram { title: string; item: string; amount: string; season: string; barangay: string; date: string; venue: string; bring: string; open: boolean }

/** Programs the office chose to publish. Anything finished or without a title is left out. */
export function publicPrograms(value: unknown): PublicProgram[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item): PublicProgram[] => {
    const title = text(item?.title, 160);
    if (!title || !['Active', 'Upcoming'].includes(item.status)) return [];
    return [{
      title, item: text(item.item, 200), amount: text(item.amount, 80), season: text(item.season, 80), barangay: text(item.barangay, 80) || 'All Barangays',
      date: /^\d{4}-\d{2}-\d{2}$/.test(item.date) ? item.date : '', venue: text(item.venue, 160), bring: text(item.bring, 300), open: item.status === 'Active'
    }];
  }).sort((a, b) => Number(b.open) - Number(a.open) || (a.date || '9999').localeCompare(b.date || '9999'));
}
