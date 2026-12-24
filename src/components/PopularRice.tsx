import { useEffect, useState } from 'react';
import { supabase } from '../supabase';
import { popularRice } from '../data/landingContent';
import type { PopularVarieties } from '../data/landingContent';
import { landingText } from '../locales/landing';
import type { Language } from '../types';

/** Undefined while loading, null when the database cannot answer. */
export function usePopularRice() {
  const [data, setData] = useState<PopularVarieties | null>();
  useEffect(() => {
    let active = true;
    const load = () => { if (!document.hidden) void supabase.rpc('public_popular_varieties').then(({ data: result, error }) => { if (active) setData((old) => error ? old ?? null : popularRice(result)); }); };
    load();
    const timer = window.setInterval(load, 300000);
    return () => { active = false; clearInterval(timer); };
  }, []);
  return data;
}

/** The varieties most farmers plant, counted from the registry. Hidden until there is something to show. */
export function PopularRice({ language }: { language: Language }) {
  const t = (text: string) => landingText(language, text);
  const data = usePopularRice();
  if (!data?.varieties.length) return null;
  return <section id="popular-rice" aria-labelledby="popular-rice-title" className="mx-auto mt-12 w-full max-w-7xl scroll-mt-24 px-4 sm:px-6">
    <div className="grid gap-8 lg:grid-cols-[1fr_2fr]">
      <div><h2 id="popular-rice-title" className="text-2xl font-bold sm:text-3xl">{t('Most planted rice varieties')}</h2>
        <p className="mt-2 max-w-[60ch] leading-relaxed">{t('Counted from the farm records of Silago farmers.')}</p>
        <p className="mt-4 max-w-[60ch] rounded-md bg-gov-gold-soft p-4 leading-relaxed">{t('The most planted is not always the best for your field. Ask your LFT before you choose a seed.')}</p></div>
      <ol className="border-t border-gov-line">{data.varieties.map((row, index) => <li key={row.name} className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3 border-b border-gov-line py-4">
        <span aria-hidden="true" className="text-2xl font-bold tabular-nums text-gov-gold">{index + 1}</span>
        <div><div className="flex flex-wrap items-baseline justify-between gap-x-4"><h3 className="break-words text-lg font-bold">{row.name}</h3>
          <p><strong className="tabular-nums">{row.farmers}</strong> {row.farmers === 1 ? t('farmer planted this') : t('farmers planted this')}</p></div>
          <div aria-hidden="true" className="mt-2 h-2 overflow-hidden rounded bg-slate-200"><div className="h-full bg-gov-green" style={{ width: `${Math.min(100, row.farmers / data.farmers * 100)}%` }} /></div>
          {(row.received > 0 || row.yield !== null) && <p className="mt-2 flex flex-wrap gap-x-6 text-sm">
            {row.received > 0 && <span>{t('Received this seed from the office:')} <strong className="tabular-nums">{row.received}</strong></span>}
            {row.yield !== null && <span>{t('Average harvest in tons per hectare:')} <strong className="tabular-nums">{row.yield}</strong></span>}</p>}</div></li>)}</ol>
    </div>
  </section>;
}
