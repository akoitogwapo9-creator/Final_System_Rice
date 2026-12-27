import { useEffect, useState } from 'react';
import type { Guide } from '../data/guides';
import { farmerText } from '../locales/farmer';
import { carriedPosts } from '../utils/publicPosts';
import { supabaseClient } from '../utils/supabaseClient';

/** Guides the MAO published. Nothing is shown when there is none. */
export function PublicGuides({ language, inPage }: { language: 'EN' | 'CEB'; /** Inside a page that already has its own width. */ inPage?: boolean }) {
  const [rows, setRows] = useState<Guide[]>([]);
  useEffect(() => { let active = true; void Promise.all([supabaseClient.rpc('public_guides'), carriedPosts().catch(() => null)]).then(([{ data }, carried]) => { if (active) setRows([...(Array.isArray(data) ? data as Guide[] : []), ...(carried?.guides || [])]); }).catch(() => {}); return () => { active = false; }; }, []);
  if (!rows.length) return null;
  const topics = [...new Set(rows.map((row) => row.topic))];
  return <section id="guides" aria-labelledby="guides-title" className={inPage ? '' : 'mx-auto mt-12 w-full max-w-7xl scroll-mt-24 px-4 sm:px-6'}><h2 id="guides-title" className={inPage ? 'text-xl font-bold' : 'text-2xl font-bold sm:text-3xl'}>{farmerText(language, 'Farming guides')}</h2>
    <div className={inPage ? 'mt-3 space-y-5 rounded-lg border border-gov-line bg-white p-4' : 'mt-5 grid gap-x-10 gap-y-6 lg:grid-cols-2'}>{topics.map((topic) => <div key={topic}><h3 className="text-lg font-bold">{farmerText(language, topic)}</h3>{rows.filter((row) => row.topic === topic).map((row) => <details key={row.id} className="border-b border-gov-line py-3"><summary className="cursor-pointer font-semibold text-gov-green">{row.title}</summary><p className="mt-2 max-w-[70ch] whitespace-pre-wrap leading-relaxed">{row.body}</p><p className="mt-2 text-sm text-gov-muted">{farmerText(language, 'Source')}: {row.source}</p></details>)}</div>)}</div></section>;
}
