import type { ReactNode } from 'react';
import { currentStep, fertilizerNote, fertilizerPlan, inStock, matchPests, PESTS, say, seedAdvice, SYMPTOMS } from '../data/cropGuide';
import type { Field, Pest, Stage, Symptom, Text, Weather } from '../data/cropGuide';
import { landingText } from '../locales/landing';
import type { Language } from '../types';

export interface InputItem { item: string; category: string }

/** One choice from a short list, as large buttons instead of a dropdown. */
export function Choice<T extends string>({ label, options, value, onChange, language }: { label: string; options: [T, Text][]; value: T; onChange: (value: NoInfer<T>) => void; language: Language }) {
  return <fieldset><legend className="text-sm font-semibold">{label}</legend>
    <div className="mt-1.5 flex flex-wrap gap-2">{options.map(([id, text]) => <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}
      className={`min-h-11 cursor-pointer rounded-md border px-3.5 py-2 text-sm font-semibold ${value === id ? 'border-gov-forest bg-gov-forest text-white' : 'border-gov-line-strong bg-white text-gov-ink hover:bg-gov-green-soft'}`}>{say(language, text)}</button>)}</div></fieldset>;
}

export function SeedGuide({ weather, field, items, language }: { weather: Weather; field: Field; items: InputItem[] | null; language: Language }) {
  const t = (text: string) => landingText(language, text);
  const seeds = items?.filter((item) => item.category === 'Seed').map((item) => item.item) || [];
  return <ol className="divide-y divide-gov-line">{seedAdvice(weather, field).map((seed, index) => <li key={seed.name} className="flex gap-4 py-4 first:pt-0">
    <span aria-hidden="true" className="w-6 shrink-0 text-2xl font-bold leading-7 text-gov-gold">{index + 1}</span>
    <div><h4 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-lg font-bold">{seed.name}{inStock(seed.name, seeds) && <span className="rounded bg-emerald-100 px-2 py-0.5 text-sm font-semibold text-emerald-950">{t('Available at the office')}</span>}</h4>
      <p className="leading-relaxed">{say(language, seed.why)}.</p>
      {seed.caution && <p className="mt-1 leading-relaxed text-amber-900">{say(language, seed.caution)}</p>}</div>
  </li>)}</ol>;
}

export function FertilizerGuide({ weather, stage, area, heavyRain, items, language }: { weather: Weather; stage: Stage; area: number; heavyRain: boolean; items: InputItem[] | null; language: Language }) {
  const t = (text: string) => landingText(language, text);
  const now = currentStep(stage);
  const available = items?.filter((item) => item.category === 'Fertilizer').map((item) => item.item) || [];
  return <div className="space-y-4">
    <p className="rounded-md bg-gov-gold-soft p-3 font-semibold leading-relaxed">{say(language, fertilizerNote(weather, stage, heavyRain))}</p>
    {stage === 'ripening' ? null : area > 0 ? <ol className="divide-y divide-gov-line">{fertilizerPlan(weather, area).map((step) => <li key={step.id} className={`flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-3 py-3 ${step.id === now ? 'rounded-md bg-gov-green-soft' : ''}`}>
      <div>{step.id === now && <strong className="block text-sm text-gov-green">{t('This is your next step')}</strong>}<span className="font-bold">{step.what}</span><span className="block text-sm">{say(language, step.when)}</span></div>
      <p className="text-right"><strong className="text-xl tabular-nums">{step.bags}</strong> {t('bags')}<span className="block text-sm tabular-nums">{step.kg} kg</span></p></li>)}</ol> :
      <p>{t('Enter the size of the farm to see the amount.')}</p>}
    <p className="text-sm leading-relaxed">{t('A general guide for irrigated inbred rice. The amount can change with your soil, so check with your LFT before buying.')}</p>
    {available.length > 0 && <p className="leading-relaxed"><strong>{t('Fertilizer available at the office')}:</strong> {available.join(', ')}. {t('Ask your LFT if you can receive it.')}</p>}
  </div>;
}

export function PestAdvice({ pest, language, heading, children }: { pest: Pest; language: Language; heading: string; children?: ReactNode; key?: string }) {
  const t = (text: string) => landingText(language, text);
  return <li className="rounded-md border border-gov-line p-4">
    <p className="text-sm font-semibold text-gov-green">{heading}</p><h4 className="text-lg font-bold">{say(language, pest.name)}</h4>{children}
    <p className="mt-2 leading-relaxed"><strong>{t('Do this now')}:</strong> {say(language, pest.now)}</p>
    <p className="mt-1 leading-relaxed"><strong>{t('Next planting')}:</strong> {say(language, pest.prevent)}</p></li>;
}

export function PestGuide({ symptoms, onChange, stage, language }: { symptoms: Symptom[]; onChange: (symptoms: Symptom[]) => void; stage: Stage; language: Language }) {
  const t = (text: string) => landingText(language, text);
  const matches = matchPests(symptoms, stage);
  return <div className="space-y-5">
    <fieldset><legend className="font-semibold">{t('Tick everything you see in the field')}</legend>
      <div className="mt-2 grid gap-x-6 sm:grid-cols-2">{(Object.keys(SYMPTOMS) as Symptom[]).map((id) => <label key={id} className="flex min-h-11 cursor-pointer items-center gap-3 border-b border-gov-line py-2 text-sm">
        <input type="checkbox" className="h-5 w-5 shrink-0 accent-emerald-800" checked={symptoms.includes(id)} onChange={(event) => onChange(event.target.checked ? [...symptoms, id] : symptoms.filter((item) => item !== id))} />{say(language, SYMPTOMS[id])}</label>)}</div></fieldset>
    <div aria-live="polite">{matches.length > 0 && <><ul className="space-y-3">{matches.map(({ pest, level }) => <PestAdvice key={pest.id} pest={pest} language={language} heading={level === 'Likely' ? t('Most likely') : t('Possible')} />)}</ul>
      <p className="mt-3 text-sm leading-relaxed">{t('This is a first guess from the signs you ticked. Show the plant to your LFT before you spray anything.')}</p></>}</div>
  </div>;
}

export const pestById = (id: string) => PESTS.find((pest) => pest.id === id);
