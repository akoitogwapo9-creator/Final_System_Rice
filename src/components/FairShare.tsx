import { useEffect, useState } from 'react';
import { supabase } from '../supabase';
import { landingText } from '../locales/landing';
import type { Language } from '../types';

interface Progress { title: string; category: string; season: string; status: string; barangays: { name: string; farmers: number; received: number }[] }

/** Public progress of each program. Counts only, because names stay with the office. */
export function FairShare({ language }: { language: Language }) {
  const t = (text: string) => landingText(language, text);
  const [programs, setPrograms] = useState<Progress[]>([]);
  const [chosen, setChosen] = useState(0);
  useEffect(() => {
    let active = true;
    const load = () => { if (!document.hidden) void supabase.rpc('public_distribution_progress').then(({ data }) => { if (active && Array.isArray(data)) setPrograms(data.filter((item) => item?.barangays?.length)); }); };
    load();
    const timer = window.setInterval(load, 300000);
    return () => { active = false; clearInterval(timer); };
  }, []);
  const program = programs[chosen] || programs[0];
  if (!program) return null;
  const sum = (key: 'farmers' | 'received') => program.barangays.reduce((total, row) => total + row[key], 0);
  return <section id="distribution" aria-labelledby="distribution-title" className="mx-auto mt-12 w-full max-w-7xl scroll-mt-24 px-4 sm:px-6">
    <div className="rounded-xl border border-gov-line bg-white p-5 sm:p-8">
      <div className="grid gap-6 lg:grid-cols-2"><div><h2 id="distribution-title" className="text-2xl font-bold sm:text-3xl">{t('How many farmers have received?')}</h2>
        <p className="mt-2 max-w-[60ch] leading-relaxed">{t('Each new release needs a signed receipt. A farmer cannot receive twice from the same program.')}</p></div>
        <div>{programs.length > 1 ? <label className="block text-sm font-semibold">{t('Program')}<select value={programs.indexOf(program)} onChange={(event) => setChosen(Number(event.target.value))} className="mt-1.5 block w-full rounded-md border border-gov-line-strong bg-white p-3 text-base font-normal">{programs.map((item, index) => <option key={index} value={index}>{item.title}, {item.season}</option>)}</select></label> :
          <p className="font-semibold">{program.title}, {program.season}</p>}
          <p className="mt-4"><strong className="text-4xl font-extrabold tabular-nums text-gov-forest">{sum('received')}</strong> <span className="text-lg">/ {sum('farmers')} {t('farmers have received')}</span></p>
          {program.status === 'Completed' && <p className="mt-1 font-semibold">{t('This program is finished.')}</p>}</div></div>
      <ul className="mt-6 grid gap-x-10 border-t border-gov-line sm:grid-cols-2 lg:grid-cols-3">{program.barangays.map((row) => <li key={row.name} className="border-b border-gov-line py-3">
        <div className="flex justify-between gap-3"><strong>{row.name}</strong><span className="tabular-nums">{row.received} / {row.farmers}</span></div>
        <div aria-hidden="true" className="mt-2 h-2 overflow-hidden rounded bg-slate-200"><div className="h-full bg-gov-green" style={{ width: `${row.farmers ? Math.min(100, row.received / row.farmers * 100) : 0}%` }} /></div></li>)}</ul>
      <p className="mt-5 text-sm leading-relaxed">{t('Names are not shown here to protect the farmers. If you think your record is wrong, ask your LFT or visit the Municipal Agriculture Office.')}</p>
    </div>
  </section>;
}
