import { useState } from 'react';
import type { ReactNode } from 'react';
import { aidRules, DEFAULT_RULES, priorityRules } from '../data/aidRules';
import type { AidRules } from '../data/aidRules';
import { OFFICE_INPUT_CLASS } from './OfficeFormPrimitives';

const field = `${OFFICE_INPUT_CLASS} mt-1 !text-sm`;
const PORTIONS = { whole: 'Whole units only', half: 'Halves are allowed', exact: 'Exact amount, with decimals' };
const SHARES = { farmers: 'By the number of eligible farmers', need: 'By the amount their farms need', none: 'One list for the whole town' };

/** The rules in force, in plain words, for the screen and the printed list. */
export const rulesInWords = (rules: AidRules, unit: string): [string, string][] => [
  ['Most for one farmer', rules.maxPerFarmer ? `${rules.maxPerFarmer} ${unit}` : 'No limit set'], ['Dividing a unit', PORTIONS[rules.portions]],
  ['Farm area to confirm first', `More than ${rules.checkHa} ha`], ['Largest farm that can join', rules.maxFarmHa ? `${rules.maxFarmHa} ha` : 'No limit set'],
  ['MAO approval of the list', rules.needApproval ? 'Required before giving' : 'Not required'], ['RSBSA number', rules.needRsbsa ? 'Required' : 'Not required'], ['MAO verification', rules.needVerified ? 'Required' : 'Not required'],
  ['Assistance that counts', `Received in the last ${rules.periodMonths} months`], ['Same input again', `Not within ${rules.repeatMonths} months`], ['Share of each barangay', SHARES[rules.shareBy]]];

export function AidRulesForm({ rules, onSave, onClose }: { rules: AidRules; onSave: (rules: AidRules) => void; onClose: () => void }) {
  const [draft, setDraft] = useState<Record<string, unknown>>({ ...rules });
  const [points, setPoints] = useState<(string | number)[]>(rules.points);
  const number = (key: keyof AidRules, label: string, note: string, more: { min?: number; max?: number; step?: string; required?: boolean } = {}) => <label className="block text-sm font-semibold">{label}
    <input type="number" inputMode="decimal" min={more.min ?? 0.1} max={more.max} step={more.step || 'any'} required={more.required} value={String(draft[key] ?? '')} onChange={(event) => setDraft({ ...draft, [key]: event.target.value })} className={field} /><span className="mt-1 block font-normal text-gov-muted">{note}</span></label>;
  const choice = (key: keyof AidRules, label: string, options: Record<string, string>) => <label className="block text-sm font-semibold">{label}
    <select value={String(draft[key])} onChange={(event) => setDraft({ ...draft, [key]: event.target.value })} className={field}>{Object.entries(options).map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></label>;
  const tick = (key: keyof AidRules, label: string) => <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={draft[key] === true} onChange={(event) => setDraft({ ...draft, [key]: event.target.checked })} /> {label}</label>;
  const part = (title: string, children: ReactNode) => <fieldset className="border-t border-gov-line pt-4"><legend className="float-left mb-3 w-full text-base font-bold">{title}</legend><div className="clear-both grid gap-4 sm:grid-cols-2">{children}</div></fieldset>;
  return <form aria-label="Program rules" className="space-y-5" onSubmit={(event) => { event.preventDefault(); onSave(aidRules({ ...draft, points: points.map((value) => value === '' ? NaN : Number(value)) } as Partial<AidRules>)); }}>
    <p className="text-sm">Follow the guidelines of the agency that funds this program. The same rules apply to every farmer.</p>
    {part('How much', <>{number('maxPerFarmer', 'Most units for one farmer', 'Leave blank for no limit.')}{choice('portions', 'Can a bag or kilo be divided?', PORTIONS)}</>)}
    {part('Who can receive', <>{number('checkHa', 'Confirm farms above (ha)', 'These wait until you confirm the area.', { required: true })}{number('maxFarmHa', 'Largest farm that can join (ha)', 'Leave blank for no limit.')}
      {tick('needRsbsa', 'An RSBSA number is required')}{tick('needVerified', 'The MAO must verify the farmer first')}{tick('needApproval', 'The MAO must approve the list before anything is given')}</>)}
    {part('Past assistance', <>{number('periodMonths', 'Count assistance from the last (months)', 'Nothing received in this time means high priority.', { min: 1, max: 60, step: '1', required: true })}{number('repeatMonths', 'Same input again only after (months)', 'The same input in one season always needs approval.', { min: 1, max: 60, step: '1', required: true })}</>)}
    {part('Share of each barangay', choice('shareBy', 'How is the stock divided?', SHARES))}
    {part('Most points for each rule', priorityRules().map(([name], index) => <label key={name} className="block text-sm font-semibold">{name}<input type="number" min={0} max={100} step="1" required value={points[index]} onChange={(event) => setPoints(points.map((value, at) => at === index ? event.target.value : value))} className={field} /></label>))}
    <div className="flex flex-wrap justify-end gap-2 border-t border-gov-line pt-4"><button type="button" className="gov-btn gov-btn-secondary mr-auto" onClick={() => { setDraft({ ...DEFAULT_RULES }); setPoints(DEFAULT_RULES.points); }}>Use the usual rules</button>
      <button type="button" className="gov-btn gov-btn-secondary" onClick={onClose}>Cancel</button><button className="gov-btn gov-btn-primary">Save rules</button></div>
  </form>;
}
