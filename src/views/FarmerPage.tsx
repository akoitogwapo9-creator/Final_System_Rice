import { Bell, Bug, CheckCircle2, Clock, CloudSun, HandHelping, KeyRound, Lock, LogOut, MessageSquare, Package, Sprout, Waves } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { OpenPrograms } from '../components/OpenPrograms';
import { LogoRow } from '../components/RegistryMarks';
import { PublicGuides } from '../components/PublicGuides';
import { NoticeExtras, PublicNotices } from '../components/PublicNotices';
import type { PublicNotice } from '../utils/notices';
import { cardCode, showCode } from '../data/farmerCard';
import { openRecord } from '../data/farmerCode';
import { KINDS, statusName } from '../data/fieldReports';
import { FARMER_KINDS, mobileDigits, NOTE_LIMIT, stillWaiting } from '../data/farmerMessage';
import type { Kept } from '../data/farmerMessage';
import type { ReportKind } from '../data/fieldReports';
import { harvestAdvice } from '../data/harvestAdvice';
import { outlook } from '../data/outlook';
import type { Day } from '../data/outlook';
import { calculateCropGrowthStage } from '../data/riceVarieties';
import { farmerText } from '../locales/farmer';
import { sendMessage } from '../utils/farmerInbox';
import { carriedPosts } from '../utils/publicPosts';
import { supabaseClient } from '../utils/supabaseClient';
import { absent } from '../utils/settingsStore';
import { smallPhoto } from '../utils/smallPhoto';

interface Farm { id: string; name: string; label: string; barangay: string; area: number; variety: string | null; planted: string | null; water: string | null; lat: number | null; lng: number | null; rsbsa: string | null; farmer_verified: boolean; farm_verified: boolean; finished: boolean }
interface Home { farms: Farm[]; assistance: { date: string | null; item: string | null; amount: string | null; season: string | null; receipt: string | null }[]; notices: (Pick<PublicNotice, 'id' | 'kind' | 'title' | 'body' | 'source' | 'valid_until'> & Partial<PublicNotice> & { created_at: string; read: boolean })[] | null; reports: ({ id: string; kind: string; topic: string; notes: string; status: string; date: string; steps: { status: string; note: string; at: string }[] }[]) | null }

const KEY = 'silago_farmer_session';
const read = (key: string) => { try { return sessionStorage.getItem(key) || ''; } catch { return ''; } };
const keep = (value: string) => { try { if (value) sessionStorage.setItem(KEY, value); else sessionStorage.removeItem(KEY); } catch {} };
const day = (value: string) => { const date = new Date(value); return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('en-PH', { dateStyle: 'medium', timeZone: 'Asia/Manila' }); };
const ICONS = { farm: Sprout, assistance: Package, notices: Bell, report: MessageSquare };
const field = 'mt-1 block w-full rounded border border-gov-line-strong bg-white px-3 py-3 text-base text-gov-ink';

/** The farmer's own record. The database returns only what belongs to the card that signed in. */
export function FarmerPage() {
  const [language, setLanguage] = useState<'EN' | 'CEB'>(() => { try { return localStorage.getItem('silago_farmer_language') === 'EN' ? 'EN' : 'CEB'; } catch { return 'CEB'; } });
  const [token, setToken] = useState(() => read(KEY));
  const [card, setCard] = useState(() => { const code = cardCode(window.location.hash); return code ? showCode(code) : ''; });
  const [home, setHome] = useState<Home | null>(null);
  const [part, setPart] = useState<'farm' | 'notices' | 'assistance' | 'report'>('farm');
  const [about, setAbout] = useState<(typeof FARMER_KINDS)[number]>('Request');
  const [all, setAll] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  /** Farmer cards need their own part of the database. Without it nobody can sign in, so the form is not shown. */
  const [cards, setCards] = useState<boolean | null>(null);
  /** True when the page could not reach the office. The code already typed or scanned stays while trying again. */
  const [lost, setLost] = useState(false);
  const [tries, setTries] = useState(0);
  useEffect(() => { let active = true; Promise.resolve(supabaseClient.rpc('farmer_sign_out', { token: '' })).then(({ error: failed }) => { if (active) setCards(!absent(failed?.code)); }).catch(() => { if (active) setCards(true); }); return () => { active = false; }; }, [tries]);
  /** Open programs and office contacts, as the office shows them on the public page. */
  const [office, setOffice] = useState<Awaited<ReturnType<typeof carriedPosts>> | null>(null);
  useEffect(() => { let active = true; setLost(false); carriedPosts().then((posts) => { if (active) setOffice(posts); }).catch(() => { if (active) setLost(true); }); return () => { active = false; }; }, [tries]);
  const contacts = ([['Office hours', office?.contact.schedule], ['Mobile', office?.contact.mobile], ['Telephone', office?.contact.hotline]] as const).filter(([, value]) => typeof value === 'string' && value.trim());
  const t = (text: string) => farmerText(language, text);
  const choose = (value: 'EN' | 'CEB') => { setLanguage(value); try { localStorage.setItem('silago_farmer_language', value); } catch {} };
  const explain = (failed: { code?: string; message?: string }) => !navigator.onLine || /failed to fetch|networkerror/i.test(failed.message || '') ? 'You are offline. Connect to the internet, then try again.' : ['PGRST202', '42883'].includes(failed.code || '') ? 'The farmer page is not open yet. Please visit the office.' : failed.message || 'Try again.';
  const load = useCallback(async (key: string) => {
    // Without the database part, the code itself opens the locked copy on the public page.
    if (cards === null) return;
    if (!cards) {
      try {
        const found = await openRecord<Home>(cardCode(key), (await carriedPosts(true)).farmers);
        if (found) { keep(cardCode(key)); setHome(found); setToken(cardCode(key)); setError(''); } else { keep(''); setToken(''); setHome(null); setError('The access code is wrong or was replaced. Ask the office for a new one.'); }
      } catch { setError(navigator.onLine ? 'The record could not be opened. Try again.' : 'You are offline. Connect to the internet, then try again.'); }
      return;
    }
    const { data, error: failed } = await supabaseClient.rpc('farmer_home', { token: key });
    if (failed) { setError(explain(failed)); if (failed.code === '42501') { keep(''); setToken(''); setHome(null); } } else { setHome(data); setError(''); }
  }, [cards]);
  useEffect(() => { document.title = 'My farm, Silago Rice Registry'; }, []);
  useEffect(() => { if (token && !home) void load(token); }, [token, load]); // A code that was just typed has already opened its record.
  // The card number is taken out of the address bar once it is read.
  useEffect(() => { if (window.location.hash) window.history.replaceState({}, '', window.location.pathname); }, []);
  const signIn = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!cards) { setBusy(true); setError(''); await load(card); setBusy(false); return; }
    const pin = String(new FormData(event.currentTarget).get('pin') || '').trim();
    setBusy(true); setError('');
    const { data, error: failed } = await supabaseClient.rpc('farmer_sign_in', { card, pin });
    setBusy(false);
    if (failed) setError(explain(failed)); else if (!data?.token) setError(data?.error || 'The access code or PIN is wrong.'); else { keep(data.token); setToken(data.token); }
  };
  const signOut = () => { if (cards) void supabaseClient.rpc('farmer_sign_out', { token }).then(() => {}); keep(''); setToken(''); setHome(null); setPart('farm'); setCard(''); };
  const unread = home?.notices?.filter((notice) => !notice.read).length || 0;
  const openPart = (value: typeof part) => { setPart(value); setAbout('Request'); if (value === 'notices' && unread) void supabaseClient.rpc('farmer_read_notices', { token }).then(() => {}); };
  // Private notices and reports show only where the database has them.
  const tabs = ([['farm', 'My farm'], ['assistance', 'Assistance'], ['notices', 'Notices'], ['report', cards ? 'Report' : 'Message the office']] as const).filter(([value]) => value === 'notices' ? home?.notices : value !== 'report' || !cards || home?.reports);
  const area = Number((home?.farms || []).reduce((sum, farm) => sum + (Number(farm.area) || 0), 0).toFixed(2));
  const mobile = mobileDigits(office?.contact.mobile);
  const languages = <div className="flex items-center gap-2 text-sm" role="group" aria-label="Language">{(['CEB', 'EN'] as const).map((value) => <button key={value} type="button" aria-pressed={language === value} className={`min-h-10 cursor-pointer rounded px-3 font-semibold ${language === value ? 'bg-white text-gov-ink' : 'border border-white/50'}`} onClick={() => choose(value)}>{value === 'CEB' ? 'Bisaya' : 'English'}</button>)}</div>;
  return <div className="min-h-screen bg-gov-canvas text-base text-gov-ink">
    {token ? <header className="border-b-2 border-gov-gold bg-gov-forest text-white"><div className="mx-auto max-w-4xl px-4 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><div className="max-sm:hidden"><LogoRow logos={office?.logos} className="max-w-[11rem] shrink-0" /></div><div><h1 className="font-serif text-xl font-bold leading-tight">{t('My farm')}</h1><p className="text-sm text-amber-200">Municipal Agriculture Office, Silago</p></div></div>
          <div className="flex flex-wrap items-center gap-2 max-sm:w-full max-sm:justify-between">{languages}<button type="button" className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded px-3 text-sm font-semibold hover:bg-white/10" onClick={signOut}><LogOut aria-hidden="true" className="h-4 w-4" />{t('Sign out')}</button></div></div>
        {home && <div className="mt-4 border-t border-white/20 pt-4"><p className="text-2xl font-bold leading-tight">{home.farms[0].name}</p><p className="mt-1 text-white/85">{home.farms.length} {t(home.farms.length === 1 ? 'farm' : 'farms')}{area > 0 && `, ${area} ha`}</p></div>}</div></header> :
      <div className="flex flex-col bg-emerald-950 px-4 pb-10 pt-4 sm:min-h-[85vh]">
        <div className="mx-auto mb-6 flex w-full max-w-3xl flex-wrap items-center justify-between gap-3 text-white"><a href="/" className="inline-flex min-h-10 items-center font-semibold underline">{t('Back to the main page')}</a>{languages}</div>
        <section aria-labelledby="sign-in-title" className="mx-auto w-full max-w-[480px] overflow-hidden rounded-md border border-gov-line-strong bg-white shadow-2xl sm:my-auto">
          <div className="flex items-center gap-3 border-b-2 border-gov-gold bg-gov-forest p-5 text-white sm:p-6"><LogoRow logos={office?.logos} className="max-w-[11rem] shrink-0" /><div><h1 id="sign-in-title" className="font-serif text-xl font-bold leading-tight">{t('Farmer Sign In')}</h1><p className="text-sm text-amber-200">Municipal Agriculture Office, Silago</p></div></div>
          <div className="space-y-4 p-5 sm:p-6">
            {error && <p role="alert" className="rounded-md border border-red-300 bg-red-50 p-3 font-semibold text-red-900">{t(error)}</p>}
            {lost ? <><p role="alert">{t('You are offline. Connect to the internet, then try again.')}</p><button type="button" className="gov-btn gov-btn-primary min-h-12 w-full text-base" onClick={() => setTries(tries + 1)}>{t('Try again')}</button></> :
            cards === null || !office ? <p role="status">{t('Loading…')}</p> :
            !cards && !office.farmers.length ? <p>{t('Read the programs, news and farming guides of the MAO here. To see your own farm record or what you received, visit the Municipal Agriculture Office.')}</p> :
            <form onSubmit={signIn} className="space-y-4">
              <label className="block font-semibold">{t('Access code')}<span className="relative block"><KeyRound aria-hidden="true" className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-gov-muted" /><input required value={card} onChange={(event) => { setCard(event.target.value); setError(''); }} onBlur={() => { const code = cardCode(card); if (code) setCard(showCode(code)); }} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder={cards ? 'ABCDE-23456' : 'ABCD-2345-WXYZ'} className={`${field} pl-11 uppercase tracking-wide`} /></span></label>
              {cards && <label className="block font-semibold">{t('PIN')}<span className="relative block"><Lock aria-hidden="true" className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-gov-muted" /><input name="pin" type="password" inputMode="numeric" required minLength={6} maxLength={6} autoComplete="off" className={`${field} pl-11`} /></span></label>}
              <button className="gov-btn gov-btn-primary min-h-12 w-full text-base" disabled={busy}>{t(busy ? 'Signing in…' : 'Sign in')}</button>
              <div className="space-y-2 border-t border-gov-line pt-4 text-sm"><p>{t(cards ? 'The office gives you the access code and the PIN. None yet? Ask your field technician or visit the Municipal Agriculture Office.' : 'The office gives you the access code. None yet? Ask your field technician or visit the Municipal Agriculture Office.')}</p><p className="font-semibold">{t(cards ? 'Never tell anyone your PIN. The office will never ask for it.' : 'Keep your code like a key. Anyone who has it can open your record.')}</p></div></form>}
          </div></section></div>}
    {home && <nav aria-label="My record" className="sticky top-0 z-10 border-b border-gov-line bg-white"><div className="mx-auto flex max-w-4xl sm:px-4">{tabs.map(([value, name]) => { const Icon = ICONS[value]; return <button key={value} type="button" aria-pressed={part === value} className={`flex min-h-16 flex-1 cursor-pointer flex-col items-center justify-center gap-1 border-b-4 px-1 py-2 text-center text-sm font-semibold leading-tight focus-visible:-outline-offset-4 sm:flex-row sm:gap-2 sm:text-base ${part === value ? 'border-gov-green bg-gov-green-soft text-gov-green' : 'border-transparent text-gov-ink hover:bg-gov-canvas'}`} onClick={() => openPart(value)}><Icon aria-hidden="true" className="h-5 w-5 shrink-0" /><span>{t(name)}{value === 'notices' && unread > 0 && ` (${unread})`}</span></button>; })}</div></nav>}
    <main className={`mx-auto space-y-6 px-4 py-6 ${token ? 'max-w-4xl' : 'max-w-3xl'}`}>
      {token && error && <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-4 font-semibold text-red-900">{t(error)}</p>}
      {!token ? null :
      !home ? !error && <p role="status">{t('Loading…')}</p> : <>
        {part === 'farm' && <div className={`grid items-start gap-5 ${home.farms.length > 1 ? 'md:grid-cols-2' : ''}`}>{home.farms.map((farm) => <FarmBox key={farm.id} farm={farm} t={t} language={language} />)}</div>}
        {part === 'farm' && (cards ? <p>{t(home.reports ? 'Something wrong? Send a complaint under Report.' : 'Something wrong? Tell the Municipal Agriculture Office.')}</p> :
          <section aria-labelledby="need-title"><h2 id="need-title" className="text-xl font-bold">{t('What do you need?')}</h2><div className="mt-3 grid gap-3 sm:grid-cols-3">{([['Request', 'Ask for seed or a visit', HandHelping], ['Pest or disease', 'Report a pest', Bug], ['Flood', 'Report a flood', Waves]] as const).map(([kind, name, Icon]) => <button key={kind} type="button" className="flex min-h-16 cursor-pointer items-center gap-3 rounded-lg border border-gov-line-strong bg-white px-4 text-left font-semibold hover:border-gov-green hover:bg-gov-green-soft" onClick={() => { setAbout(kind); setPart('report'); window.scrollTo({ top: 0 }); }}><Icon aria-hidden="true" className="h-6 w-6 shrink-0 text-gov-green" />{t(name)}</button>)}</div></section>)}
        {part === 'notices' && home.notices && <ul aria-label={t('Notices')} className="space-y-3">{!home.notices.length && <li>{t('No notice yet.')}</li>}{home.notices.map((notice) => <li key={notice.id} className="rounded-lg border border-gov-line bg-white p-4"><strong className="text-lg">{notice.title}</strong>{!notice.read && <span className="ml-2 rounded bg-amber-100 px-2 py-0.5 text-sm font-semibold text-amber-950">{t('New')}</span>}<p className="mt-1 whitespace-pre-wrap">{notice.body}</p><NoticeExtras notice={notice} language={language} /><p className="mt-2 text-sm text-gov-muted">{day(notice.created_at)}{notice.source && `. ${t('From')}: ${notice.source}`}{notice.valid_until && `. ${t('Good until')} ${day(notice.valid_until)}`}</p></li>)}</ul>}
        {part === 'assistance' && <section aria-label={t('Assistance')} className="rounded-lg border border-gov-line bg-white p-4 sm:p-5">{!home.assistance.length ? <p>{t('No assistance is recorded yet.')}</p> : <><h2 className="text-lg font-bold">{t('What I received')} ({home.assistance.length})</h2><ul className="divide-y divide-gov-line">{home.assistance.slice(0, all ? undefined : 5).map((row, index) => <li key={index} className="py-3"><span className="flex flex-wrap justify-between gap-x-4"><strong>{row.item || t('Assistance')}</strong>{row.amount && <strong className="text-gov-green">{row.amount}</strong>}</span><span className="block text-sm text-gov-muted">{row.date ? day(row.date) : t('Not recorded')}{row.season && `, ${row.season}`}{row.receipt && `. ${t('Receipt')} ${row.receipt}`}</span></li>)}</ul>{home.assistance.length > 5 && <button type="button" className="gov-btn gov-btn-secondary min-h-11" onClick={() => setAll(!all)}>{t(all ? 'Show less' : 'Show all')}</button>}</>}<p className="mt-3 text-sm">{t('Tell the office if an item here was not received or the amount is wrong.')}</p>{!cards && <button type="button" className="gov-btn gov-btn-secondary mt-2 min-h-11" onClick={() => { setAbout('Complaint'); setPart('report'); }}>{t('Something is wrong here')}</button>}</section>}
        {part === 'report' && !cards && <MessageOffice home={home} code={token} first={about} t={t} onCheck={() => load(token)} />}
        {part === 'report' && cards && home.reports && <SendReport farms={home.farms} token={token} t={t} explain={explain} onSent={() => load(token)} reports={home.reports} />}</>}
      {!token && <OpenPrograms value={office?.programs} language={language} inPage />}
      {(!token || home && !home.notices && part === 'farm') && <PublicNotices language={language} />}
      {(!token || part === 'farm') && <PublicGuides language={language} inPage />}
      {contacts.length > 0 && <section aria-labelledby="contact-title"><h2 id="contact-title" className="text-xl font-bold">{t('Contact the office')}</h2><dl className="mt-3 grid gap-3 rounded-lg border border-gov-line bg-white p-4 sm:grid-cols-3">{contacts.map(([name, value]) => <div key={name}><dt className="text-sm text-gov-muted">{t(name)}</dt><dd className="font-semibold">{name === 'Mobile' && mobile ? <a href={'tel:+63' + mobile.slice(1)} className="text-gov-green underline">{t('Call')} {mobile}</a> : value}</dd></div>)}</dl></section>}
      {token && <p><a href="/" className="font-semibold text-gov-green underline">{t('Back to the main page')}</a></p>}</main></div>;
}

function FarmBox({ farm, t, language }: { farm: Farm; t: (text: string) => string; language: 'EN' | 'CEB' }) {
  const [days, setDays] = useState<Day[] | null>(null);
  const [state, setState] = useState('');
  const growth = farm.planted && !farm.finished ? calculateCropGrowthStage(farm.planted, farm.variety || '') : null;
  const left = growth && growth.stage !== 'N/A' ? Math.round((Date.parse(growth.estimatedHarvestDate) - Date.parse(new Date(Date.now() + 28800000).toISOString().slice(0, 10))) / 86400000) : null;
  const check = async () => { setState('Checking…'); try { setDays(await outlook(Number(farm.lat), Number(farm.lng))); setState(''); } catch { setState('The forecast could not be loaded. Try again later.'); } };
  const headline = farm.finished ? t('Harvested or finished') : left === null ? t('No planting date yet') : left > 0 ? `${left} ${t(left === 1 ? 'day to harvest' : 'days to harvest')}` : t('Check if the rice is ready to harvest');
  const facts = [['Crop stage', growth && left !== null && t(growth.stage)], ['Area', farm.area && `${farm.area} ha`], ['Variety', farm.variety]];
  return <section aria-label={farm.label} className="overflow-hidden rounded-lg border border-gov-line bg-white">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gov-line p-4 sm:px-5"><h2 className="text-lg font-bold">{farm.label}, {farm.barangay}</h2><p className={`inline-flex items-center gap-1.5 rounded px-2 py-1 text-sm font-semibold ${farm.farm_verified ? 'bg-gov-green-soft text-gov-green' : 'bg-amber-100 text-amber-950'}`}>{farm.farm_verified ? <CheckCircle2 aria-hidden="true" className="h-4 w-4" /> : <Clock aria-hidden="true" className="h-4 w-4" />}{t(farm.farm_verified ? 'Verified by the MAO' : 'Waiting for the MAO to verify')}</p></div>
    <div className="space-y-5 p-4 sm:p-5"><div><p className={`text-2xl font-bold ${left === null ? "text-gov-muted" : "text-gov-green"}`}>{headline}</p>
      {growth && left !== null && <><div role="progressbar" aria-label={t('Crop stage')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={growth.percentageMaturity} className="mt-3 h-3 overflow-hidden rounded-full bg-gov-line"><div className="h-full rounded-full bg-gov-green" style={{ width: `${growth.percentageMaturity}%` }} /></div>
        <dl className="mt-2 flex justify-between gap-4"><div><dt className="text-sm text-gov-muted">{t('Planted')}</dt><dd className="font-semibold">{day(farm.planted!)}</dd></div><div className="text-right"><dt className="text-sm text-gov-muted">{t('Expected harvest')}</dt><dd className="font-semibold">{day(growth.estimatedHarvestDate)}</dd></div></dl></>}</div>
    <dl className="divide-y divide-gov-line border-y border-gov-line">{facts.map(([name, value]) => <div key={String(name)} className="flex justify-between gap-4 py-2.5"><dt className="text-gov-muted">{t(String(name))}</dt><dd className="text-right font-semibold">{value || t('Not recorded')}</dd></div>)}</dl>
    {!!farm.lat && !!farm.lng && <div>{days && <h3 className="font-bold">{t('Weather and harvest')}</h3>}{!days ? <button type="button" className="gov-btn gov-btn-secondary min-h-12 w-full justify-center text-base" disabled={state === 'Checking…'} onClick={() => void check()}><CloudSun aria-hidden="true" className="h-5 w-5" />{t(state === 'Checking…' ? state : 'Check the 7-day weather')}</button> : <>{left !== null && <p className="mt-2 rounded-md bg-gov-green-soft p-3">{harvestAdvice(left, days, language).text}</p>}<ul className="mt-2 divide-y divide-gov-line">{days.map((item) => <li key={item.date} className="py-2"><div className="flex justify-between"><span>{day(item.date)}</span><span className={item.rain >= 20 ? 'font-bold text-red-800' : ''}>{Math.round(item.rain)} {t('mm rain')}, {Math.round(item.heat)}°C</span></div>{item.from && <p className="text-sm text-gov-muted">{t('Wind from')} {t(item.from)}, {Math.round(item.wind)} km/h</p>}{item.thunder && <p className="font-semibold text-red-800">{t('Thunderstorm possible. Stay off open fields.')}</p>}</li>)}</ul></>}
      {state && state !== 'Checking…' && <p role="alert" className="mt-2">{t(state)}</p>}{days && <p className="mt-2 text-sm text-gov-muted">{t('This is a computer forecast from Open-Meteo, not a PAGASA warning. Follow PAGASA and the MDRRMO during storms.')}</p>}</div>}</div></section>;
}

function SendReport({ farms, token, t, explain, onSent, reports }: { farms: Farm[]; token: string; t: (text: string) => string; explain: (failed: { code?: string; message?: string }) => string; onSent: () => Promise<void>; reports: NonNullable<Home['reports']> }) {
  const [kind, setKind] = useState<ReportKind>('Pest or disease');
  const [photo, setPhoto] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const today = new Date(Date.now() + 28800000).toISOString().slice(0, 10);
  const send = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const form = event.currentTarget, data = new FormData(form), text = (name: string) => String(data.get(name) || '').trim();
    setBusy(true); setMessage(''); setError('');
    const { error: failed } = await supabaseClient.rpc('farmer_report', { token, report_kind: kind, parcel: text('farm'), report_topic: text('topic'), report_notes: text('notes'), report_date: text('date') || today, report_area: text('area') ? Number(text('area')) : null, photo: photo || null });
    setBusy(false);
    if (failed) { setError(explain(failed)); return; }
    form.reset(); setPhoto(''); setMessage('Sent. You will see the answer here and in Notices.'); await onSent();
  };
  return <><form onSubmit={send} className="space-y-4 rounded-lg border border-gov-line bg-white p-4 sm:p-5">
    <fieldset><legend className="font-semibold">{t('What do you want to report?')}</legend><div className="mt-2 grid grid-cols-3 gap-2">{(['Pest or disease', 'Flood', 'Complaint'] as const).map((value) => <button key={value} type="button" aria-pressed={kind === value} className={`gov-btn min-h-12 justify-center ${kind === value ? 'gov-btn-primary' : 'gov-btn-secondary'}`} onClick={() => setKind(value)}>{t(value)}</button>)}</div></fieldset>
    <label className="block font-semibold">{t('Which farm?')}<select name="farm" className={field}>{farms.map((farm) => <option key={farm.id} value={farm.id}>{farm.label}, {farm.barangay}</option>)}</select></label>
    <label className="block font-semibold">{t('About')}<select key={kind} name="topic" className={field}>{KINDS[kind].topics.map((name) => <option key={name} value={name}>{t(name)}</option>)}</select></label>
    <label className="block font-semibold">{t('What happened?')}<textarea name="notes" required minLength={5} maxLength={2000} rows={4} className={field} /></label>
    <div className="grid gap-4 sm:grid-cols-2"><label className="block font-semibold">{t('Date')}<input name="date" type="date" max={today} defaultValue={today} className={field} /></label>{kind !== 'Complaint' && <label className="block font-semibold">{t('Area affected (ha), if you know')}<input name="area" type="number" min="0" max="9999" step="0.01" inputMode="decimal" className={field} /></label>}</div>
    <label className="block font-semibold">{t('Photo (optional)')}<input type="file" accept="image/*" className="mt-1 block w-full" onChange={(event) => { const file = event.target.files?.[0]; setPhoto(''); setError(''); if (file) smallPhoto(file).then(setPhoto).catch((reason) => setError(reason.message)); }} /></label>
    {photo && <img src={photo} alt="" className="max-h-48 rounded border border-gov-line" />}
    {error && <p role="alert" className="font-semibold text-red-800">{t(error)}</p>}{message && <p role="status" className="font-semibold text-emerald-900">{t(message)}</p>}
    <button className="gov-btn gov-btn-primary min-h-12 w-full text-base" disabled={busy}>{t(busy ? 'Sending…' : 'Send to the office')}</button></form>
    <MyReports reports={reports} t={t} /></>;
}

function MyReports({ reports, t }: { reports: NonNullable<Home['reports']>; t: (text: string) => string }) {
  return <section aria-label={t('Sent messages and answers')} className="rounded-lg border border-gov-line bg-white p-4 sm:p-5"><h2 className="text-lg font-bold">{t('Sent messages and answers')}</h2>{!reports.length ? <p className="mt-2">{t('You have not sent a message yet.')}</p> : <ul className="divide-y divide-gov-line">{reports.map((report) => <li key={report.id} className="py-3"><strong>{t(report.kind)}: {t(report.topic)}</strong>, {t(report.status === 'New' ? 'Received by the office' : statusName(report.kind, report.status))}<span className="block text-sm text-gov-muted">{day(report.date)}. {report.notes}</span>{report.steps.filter((step) => step.note).map((step) => <p key={step.at} className="mt-1">{t('Answer of the office')}: {step.note}</p>)}</li>)}</ul>}</section>;
}

const boxKey = (home: Home) => 'silago_farmer_outbox:' + home.farms[0].id;
const readBox = (home: Home): Kept[] => { try { const list = JSON.parse(localStorage.getItem(boxKey(home)) || '[]'); return Array.isArray(list) ? list : []; } catch { return []; } };
const saveBox = (home: Home, list: Kept[]) => { try { localStorage.setItem(boxKey(home), JSON.stringify(list)); } catch {} };

/** The farmer's message goes straight to the office. The phone keeps it until the office has saved it, and sends it again when this page opens. */
function MessageOffice({ home, code, first, t, onCheck }: { home: Home; code: string; first: (typeof FARMER_KINDS)[number]; t: (text: string) => string; onCheck: () => Promise<void> }) {
  const [kind, setKind] = useState<(typeof FARMER_KINDS)[number]>(first);
  const today = new Date(Date.now() + 28800000).toISOString().slice(0, 10), reports = home.reports || [];
  const [box, setBox] = useState(() => stillWaiting(readBox(home), reports, today));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const waiting = stillWaiting(box, reports, today);
  const keepAll = (list: Kept[]) => { setBox(list); saveBox(home, list); };
  useEffect(() => {
    let active = true;
    void (async () => { const list = [...waiting]; for (const [at, item] of list.entries()) { try { await sendMessage(code, item); list[at] = { ...item, sent: true }; } catch { /* It stays on the phone. */ } } if (active) keepAll(list); })();
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void onCheck(); }, 60000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);
  const send = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const form = event.currentTarget, data = new FormData(form);
    const item = { id: crypto.randomUUID(), kind, topic: String(data.get('topic')), farm: String(data.get('farm')), date: today, notes: String(data.get('notes')).trim() };
    setBusy(true); setMessage(''); setError('');
    try { await sendMessage(code, item); keepAll([{ ...item, sent: true }, ...waiting]); form.reset(); setMessage('Sent to the office. The answer will show below.'); }
    catch (reason) { if (navigator.onLine) setError((reason as Error).message); else { keepAll([{ ...item, sent: false }, ...waiting]); form.reset(); setError('No internet. The message is kept on this phone and will be sent when you open this page again.'); } }
    finally { setBusy(false); }
  };
  return <><form aria-label={t('Message the office')} onSubmit={send} className="space-y-4 rounded-lg border border-gov-line bg-white p-4 sm:p-5">
      <fieldset><legend className="font-semibold">{t('What do you want to tell the office?')}</legend><div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">{FARMER_KINDS.map((value) => <button key={value} type="button" aria-pressed={kind === value} className={`gov-btn min-h-12 justify-center ${kind === value ? 'gov-btn-primary' : 'gov-btn-secondary'}`} onClick={() => setKind(value)}>{t(value)}</button>)}</div></fieldset>
      {home.farms.length > 1 ? <label className="block font-semibold">{t('Which farm?')}<select name="farm" className={field}>{home.farms.map((farm) => <option key={farm.id} value={farm.id}>{farm.label}, {farm.barangay}</option>)}</select></label> : <input type="hidden" name="farm" value={home.farms[0].id} />}
      <label className="block font-semibold">{t('About')}<select key={kind} name="topic" className={field}>{KINDS[kind].topics.map((name) => <option key={name} value={name}>{t(name)}</option>)}</select></label>
      <label className="block font-semibold">{t('Your message')}<textarea name="notes" required minLength={5} maxLength={NOTE_LIMIT} rows={4} className={field} /></label>
      {error && <p role="alert" className="font-semibold text-red-800">{t(error)}</p>}{message && <p role="status" className="font-semibold text-emerald-900">{t(message)}</p>}
      <button className="gov-btn gov-btn-primary min-h-12 w-full text-base" disabled={busy}>{t(busy ? 'Sending…' : 'Send to the office')}</button></form>
    <MyReports t={t} reports={[...waiting.map((item) => ({ ...item, status: item.sent ? 'Sent, not opened yet' : 'Not sent yet', steps: [] })), ...reports]} /></>;
}
