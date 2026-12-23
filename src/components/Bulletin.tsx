import { useEffect, useState } from 'react';
import { BARANGAYS } from '../data/barangays';
import { publicAnnouncements } from '../data/announcements';
import { outlook, type Day } from '../data/outlook';
import { landingText } from '../locales/landing';
import type { Language } from '../types';

function DateTab({ date }: { date: string }) {
  const day = new Date(date + 'T12:00');
  return <time dateTime={date} className="w-14 shrink-0 self-start overflow-hidden rounded-md border border-gov-line text-center leading-none text-gov-ink">
    <span className="block bg-gov-green py-1 text-xs font-semibold text-white">{day.toLocaleDateString('en-PH', { month: 'short' })}</span>
    <span className="block py-1.5 text-xl font-bold">{day.getDate()}</span>
  </time>;
}

/** Office notices first, then a weather note computed from the forecast so the board is never empty. */
export function Bulletin({ notices, language }: { notices: unknown; language: Language }) {
  const t = (text: string) => landingText(language, text);
  const [days, setDays] = useState<Day[] | null>();
  useEffect(() => {
    const town = BARANGAYS.find((barangay) => barangay.name === 'Poblacion District 1') || BARANGAYS[0];
    let active = true;
    outlook(town.lat, town.lng).then((value) => { if (active) setDays(value); }).catch(() => { if (active) setDays(null); });
    return () => { active = false; };
  }, []);
  const posts = publicAnnouncements(notices);
  const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
  const wet = days?.find((day) => day.rain >= 20);
  const windy = days?.find((day) => day.wind >= 35);
  const alert = wet || windy;
  return <section aria-label={t('Updates for farmers')} className="rounded-xl bg-white p-5 text-gov-ink shadow-xl shadow-black/20 sm:p-6">
    <h2 className="text-xl font-bold">{t('Updates for farmers')}</h2>
    <ul className="mt-3 max-h-[26rem] divide-y divide-gov-line overflow-y-auto">
      {posts.map((post) => <li key={post.id} className="flex gap-4 py-4">
        <DateTab date={post.date} />
        <div className="min-w-0"><h3 className="font-bold leading-snug">{post.title}</h3>
          {post.body && <p className="mt-1 whitespace-pre-line break-words text-sm leading-relaxed">{post.body}</p>}
          {post.kind !== 'General' && <p className="mt-1 text-sm font-semibold text-gov-green">{t(post.kind)}</p>}</div>
      </li>)}
      {days && <li className="flex gap-4 py-4"><DateTab date={alert?.date || today} />
        <div><h3 className="font-bold leading-snug">{wet ? t('Heavy rain is expected') : windy ? t('Strong wind is expected') : t('No heavy rain expected this week')}</h3>
          <p className="mt-1 text-sm leading-relaxed">{wet ? t('Clear the drainage and wait before applying fertilizer.') : windy ? t('Check the crop and delay spraying.') : t('A good week for fieldwork. Check the daily forecast for your barangay.')}</p></div>
      </li>}
      {!posts.length && <li className="py-4 text-sm leading-relaxed">{t('Seed, fertilizer and meeting schedules from the Municipal Agriculture Office will be posted here.')}</li>}
    </ul>
  </section>;
}
