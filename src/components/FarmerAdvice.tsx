import { useEffect, useState } from 'react';
import { supabase } from '../supabase';
import { BARANGAYS } from '../data/barangays';
import { FIELDS, STAGES, WEATHERS, weatherNow } from '../data/cropGuide';
import type { Field, Stage, Symptom, Weather } from '../data/cropGuide';
import { outlook } from '../data/outlook';
import { landingText } from '../locales/landing';
import type { Language } from '../types';
import { Choice, FertilizerGuide, PestGuide, SeedGuide } from './CropGuide';
import type { InputItem } from './CropGuide';

type Tab = 'seed' | 'fertilizer' | 'pest';

/** Advice for farmers on the landing page. Nothing they enter leaves the device. */
export function FarmerAdvice({ language }: { language: Language }) {
  const t = (text: string) => landingText(language, text);
  const [tab, setTab] = useState<Tab>('seed');
  const [weather, setWeather] = useState<Weather>(weatherNow);
  const [field, setField] = useState<Field>('irrigated');
  const [stage, setStage] = useState<Stage>('plan');
  const [area, setArea] = useState('1');
  const [symptoms, setSymptoms] = useState<Symptom[]>([]);
  const [items, setItems] = useState<InputItem[] | null>(null);
  const [heavyRain, setHeavyRain] = useState(false);
  useEffect(() => {
    let active = true;
    void supabase.rpc('public_inputs_available').then(({ data }) => { if (active && Array.isArray(data)) setItems(data); });
    const town = BARANGAYS.find((barangay) => barangay.name === 'Poblacion District 1') || BARANGAYS[0];
    outlook(town.lat, town.lng).then((days) => { if (active) setHeavyRain(days.slice(0, 4).some((day) => day.rain >= 20)); }).catch(() => {});
    return () => { active = false; };
  }, []);
  const tabs: [Tab, string][] = [['seed', t('Which seed?')], ['fertilizer', t('How much fertilizer?')], ['pest', t('What is damaging my rice?')]];
  return <section id="advice" aria-labelledby="advice-title" className="mx-auto mt-10 w-full max-w-7xl scroll-mt-24 px-4 sm:px-6">
    <div className="grid overflow-hidden rounded-xl border border-gov-line bg-white lg:grid-cols-[22rem_minmax(0,1fr)]">
      <div className="space-y-5 bg-gov-green-soft p-5 sm:p-6">
        <div><h2 id="advice-title" className="text-2xl font-bold leading-tight sm:text-3xl">{t('What does your rice need now?')}</h2>
          <p className="mt-2 leading-relaxed">{weather === 'wet' ? t('In rainy months, choose rice that will not fall over and use less fertilizer.') : t('In sunny months, rice makes better use of fertilizer. Make sure there is enough water.')}</p></div>
        <Choice label={t('Weather when you plant')} options={WEATHERS} value={weather} onChange={setWeather} language={language} />
        <Choice label={t('Your field')} options={FIELDS} value={field} onChange={setField} language={language} />
        <label className="block text-sm font-semibold">{t('How old is the crop?')}<select value={stage} onChange={(event) => setStage(event.target.value as Stage)} className="mt-1.5 block w-full rounded-md border border-gov-line-strong bg-white p-3 text-base font-normal">
          {STAGES.map(([id, text]) => <option key={id} value={id}>{text[language === 'CEB' ? 1 : 0]}</option>)}</select></label>
        <label className="block text-sm font-semibold">{t('Farm size in hectares')}<input type="number" inputMode="decimal" min="0.01" max="100" step="any" value={area} onChange={(event) => setArea(event.target.value)} className="mt-1.5 block w-full rounded-md border border-gov-line-strong bg-white p-3 text-base font-normal" /></label>
      </div>
      <div className="min-w-0 p-5 sm:p-6">
        <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label={t('What do you want to know?')}>{tabs.map(([id, label]) => <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}
          className={`min-h-11 cursor-pointer border-b-4 px-2 py-2 text-left text-base font-bold sm:px-3 ${tab === id ? 'border-gov-gold text-gov-ink' : 'border-transparent text-gov-muted hover:text-gov-ink'}`}>{label}</button>)}</div>
        {tab === 'seed' ? <><SeedGuide weather={weather} field={field} items={items} language={language} /><p className="mt-2 text-sm leading-relaxed">{t('Buy certified seed. Ask your LFT which of these grows well in your barangay.')}</p></> :
          tab === 'fertilizer' ? <FertilizerGuide weather={weather} stage={stage} area={Number(area)} heavyRain={heavyRain} items={items} language={language} /> :
          <PestGuide symptoms={symptoms} onChange={setSymptoms} stage={stage} language={language} />}
        <p className="mt-5 border-t border-gov-line pt-3 text-sm text-gov-muted">{t('Based on guides from PhilRice.')}</p>
      </div>
    </div>
  </section>;
}
