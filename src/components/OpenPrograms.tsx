import { publicPrograms } from '../data/landingContent';
import { landingText } from '../locales/landing';
import type { Language } from '../types';

/** Assistance programs the office chose to publish, with the day and place of release. */
export function OpenPrograms({ value, language, inPage }: { value: unknown; language: Language; /** Inside a page that already has its own margins. */ inPage?: boolean }) {
  const t = (text: string) => landingText(language, text);
  const programs = publicPrograms(value);
  if (!programs.length) return null;
  const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
  const day = (date: string) => new Date(date + 'T12:00:00').toLocaleDateString(language === 'CEB' ? 'fil-PH' : 'en-PH', { month: 'long', day: 'numeric', year: 'numeric' });
  return <section id="programs" aria-labelledby="programs-title" className={inPage ? '' : 'mx-auto mt-10 w-full max-w-7xl scroll-mt-24 px-4 sm:px-6'}>
    <h2 id="programs-title" className={inPage ? 'text-xl font-bold' : 'text-2xl font-bold sm:text-3xl'}>{t('Seed and fertilizer programs')}</h2>
    <ul className={`${inPage ? 'mt-3' : 'mt-5'} grid gap-4 ${!inPage && programs.length > 1 ? 'lg:grid-cols-2' : ''}`}>{programs.map((program, index) => <li key={index} className={`rounded-xl border-l-8 bg-white p-5 sm:p-6 ${program.open ? 'border-gov-green' : 'border-gov-gold'}`}>
      <p className={`font-bold ${program.open ? 'text-gov-green' : 'text-gov-gold'}`}>{program.open ? t('Open now') : t('Coming soon')}</p>
      <h3 className="mt-1 text-xl font-bold leading-snug">{program.title}</h3>
      {program.item && <p className="mt-1 leading-relaxed">{program.item}</p>}
      <dl className="mt-4 grid gap-x-6 gap-y-3 sm:grid-cols-2">{([
        [program.date && program.date < today ? t('Release started') : t('Release day'), program.date ? day(program.date) : t('Ask your LFT for the date')],
        [t('Where'), program.venue || t('Municipal Agriculture Office')],
        [t('For'), program.barangay === 'All Barangays' ? t('Farmers in all barangays') : program.barangay],
        [t('How much'), program.amount],
        [t('What to bring'), program.bring || t('A valid ID and your RSBSA number')]
      ] as [string, string][]).filter(([, text]) => text).map(([label, text]) => <div key={label}><dt className="text-sm text-gov-muted">{label}</dt><dd className="font-semibold leading-snug">{text}</dd></div>)}</dl>
    </li>)}</ul>
    <p className="mt-4 leading-relaxed">{t('Supplies are limited. Ask your LFT if you are on the approved list before you travel.')}</p>
  </section>;
}
