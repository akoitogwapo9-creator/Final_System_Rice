import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { textLink, textList, textParts } from '../data/farmerTexts';
import type { FarmParcel } from '../types';
import { keepSent, loadSent, sendTexts, textsReady } from '../utils/sendTexts';
import type { SentText } from '../utils/sendTexts';
import { OfficePanel, OFFICE_INPUT_CLASS, OFFICE_SELECT_CLASS } from './OfficeFormPrimitives';

const PAGE = 50;
const agent = typeof navigator === 'undefined' ? '' : navigator.userAgent;
const apple = /iPhone|iPad|iPod/i.test(agent), phone = apple || /Android/i.test(agent);

/** One click hands the text for every listed farmer to the SMS service, when the office set one up. Without it, texts go out from the phone of the staff.
 * The page says a text was handed over, never that a farmer received it, because it cannot know. */
export function TextFarmers({ parcels }: { parcels: FarmParcel[] }) {
  const [message, setMessage] = useState('');
  const [barangay, setBarangay] = useState('');
  const [query, setQuery] = useState('');
  const [opened, setOpened] = useState<string[]>([]);
  const [size, setSize] = useState(PAGE);
  const [note, setNote] = useState('');
  const { currentUser } = useApp(), isAdmin = currentUser?.role === 'Central Admin';
  const [service, setService] = useState<{ ready: boolean; why: string } | null>(null), ready = service?.ready === true;
  const [checks, setChecks] = useState(0);
  const [sent, setSent] = useState<SentText[]>([]);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ good: boolean; text: string } | null>(null);
  const once = useRef({ key: '', what: '' });
  useEffect(() => { let active = true; if (isAdmin) void textsReady().then((answer) => { if (active) setService(answer); }); return () => { active = false; }; }, [isAdmin, checks]);
  useEffect(() => { let active = true; if (isAdmin) { loadSent().then((rows) => { if (active) setSent(rows); }).catch(() => {}); } return () => { active = false; }; }, [isAdmin]);
  const places = useMemo(() => [...new Set(parcels.map((row) => row.barangay))].filter(Boolean).sort(), [parcels]);
  const { people, without } = useMemo(() => textList(parcels, barangay), [parcels, barangay]);
  const found = people.filter((row) => !query.trim() || `${row.name} ${row.barangay} ${row.number}`.toLowerCase().includes(query.trim().toLowerCase()));
  const words = message.trim(), parts = textParts(words);
  const copy = async (text: string, done: string) => { try { await navigator.clipboard.writeText(text); setNote(done); } catch { setNote('Could not copy. Select the text and copy it by hand.'); } };
  const again = words ? sent.find((row) => row.message === words && (!row.barangay || !barangay || row.barangay === barangay)) : undefined;
  const sendAll = async () => {
    const numbers = found.map((row) => row.number), what = JSON.stringify([words, numbers]);
    // A second try of the same text to the same farmers keeps its key, so the service does not send it twice.
    if (once.current.what !== what) once.current = { key: crypto.randomUUID(), what };
    setBusy(true); setResult(null);
    try {
      const count = await sendTexts(words, numbers, once.current.key);
      once.current = { key: '', what: '' }; setAsking(false);
      setResult({ good: true, text: `Done. The text to ${count} ${count === 1 ? 'farmer' : 'farmers'} is with the SMS service, and the office phone is sending it now. Keep that phone on. The TextBee app shows which ones were sent.` });
      try { const row = await keepSent({ message: words, people: count, barangay, by: currentUser?.name || 'Central Admin' }); setSent((rows) => [row, ...rows]); } catch { /* The texts are on their way. Only the note about them was not kept. */ }
    } catch (error) { setResult({ good: false, text: error instanceof Error ? error.message : 'The texts were not confirmed.' }); } finally { setBusy(false); }
  };
  return <div className="space-y-6">
    <OfficePanel title="Write the text"><div className="space-y-4 text-sm">
      <label className="block font-semibold">Text to the farmers<textarea rows={4} maxLength={600} value={message} onChange={(event) => { setMessage(event.target.value); setOpened([]); setNote(''); setAsking(false); setResult(null); }} placeholder="Write who it is from, what it is about, the day and the place." className={`${OFFICE_INPUT_CLASS} mt-1 !text-base`} /></label>
      <p className="text-gov-muted">{words ? `${words.length} letters. Counts as ${parts} ${parts === 1 ? 'text' : 'texts'} for each farmer.` : 'A text of up to 160 letters costs the least.'}</p></div></OfficePanel>
    <OfficePanel title={`Farmers to text (${found.length})`} subtitle="One line per mobile number. A farmer with several farms gets one text." noPadding>
      <div className="space-y-4 border-b border-gov-line p-4 text-sm sm:px-6">
        <div className="grid gap-4 sm:grid-cols-2"><label className="block font-semibold">Barangay<select value={barangay} onChange={(event) => { setBarangay(event.target.value); setSize(PAGE); setAsking(false); setResult(null); }} className={`${OFFICE_SELECT_CLASS} mt-1`}><option value="">All barangays</option>{places.map((name) => <option key={name}>{name}</option>)}</select></label>
          <label className="block font-semibold">Find a farmer<input type="search" value={query} onChange={(event) => { setQuery(event.target.value); setSize(PAGE); setAsking(false); setResult(null); }} className={`${OFFICE_INPUT_CLASS} mt-1`} /></label></div>
        {ready && (asking ? <div role="alertdialog" aria-label="Send to all" className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-950"><p><strong className="block text-base">Send this text to {found.length} {found.length === 1 ? 'farmer' : 'farmers'}{barangay ? ` in ${barangay}` : ''}?</strong>It uses about {parts * found.length} {parts * found.length === 1 ? 'text' : 'texts'} from the load of the office phone. It cannot be taken back.</p>
          {again && <p className="font-semibold">You already sent these same words on {new Date(again.at).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' })}, to {again.people} {again.people === 1 ? 'farmer' : 'farmers'}.</p>}
          <div className="flex flex-wrap gap-2"><button type="button" className="gov-btn gov-btn-primary min-h-11" disabled={busy} onClick={() => void sendAll()}>{busy ? 'Sending…' : 'Yes, send'}</button><button type="button" className="gov-btn gov-btn-secondary min-h-11" disabled={busy} onClick={() => setAsking(false)}>Cancel</button></div></div> :
          <button type="button" className="gov-btn gov-btn-primary min-h-12 w-full text-base sm:w-auto" disabled={!words || !found.length} onClick={() => { setResult(null); setAsking(true); }}>Send to all {found.length} {found.length === 1 ? 'farmer' : 'farmers'}</button>)}
        {result && <p role={result.good ? 'status' : 'alert'} className={`rounded-lg border p-3 font-semibold ${result.good ? 'border-emerald-300 bg-emerald-50 text-emerald-950' : 'border-red-300 bg-red-50 text-red-900'}`}>{result.text}</p>}
        {!ready && <p className="rounded-lg bg-amber-50 p-3 text-amber-950">{phone ? 'Click Text beside a farmer. Your text app opens with the words ready, and you press send. It uses the load of this phone.' : 'Texts are sent from a phone. Open this page on your phone to text farmers one by one, or copy the numbers and the text for your own texting app.'}</p>}
        {isAdmin && !ready && <details className="rounded-lg border border-gov-line"><summary className="cursor-pointer px-3 py-2.5 font-semibold text-gov-green">Send to all with one button</summary><div className="flex flex-wrap items-center justify-between gap-3 px-3 pb-3"><p role="status" className="min-w-0 flex-1 basis-56">{service ? service.why : 'Checking the SMS service…'}</p>{service && <button type="button" className="gov-btn gov-btn-secondary min-h-11" onClick={() => { setService(null); setChecks((count) => count + 1); }}>Check again</button>}</div></details>}
        <div className="flex flex-wrap gap-2"><button type="button" className="gov-btn gov-btn-secondary" disabled={!words} onClick={() => void copy(words, 'The text was copied.')}>Copy the text</button>
          <button type="button" className="gov-btn gov-btn-secondary" disabled={!found.length} onClick={() => void copy(found.map((row) => row.number).join(', '), `${found.length} ${found.length === 1 ? 'number was' : 'numbers were'} copied. Send to each person apart, so farmers do not see the numbers of others.`)}>Copy {found.length} {found.length === 1 ? 'number' : 'numbers'}</button></div>
        {note && <p role="status" className="font-semibold text-emerald-900">{note}</p>}
      </div>
      {!found.length ? <p className="p-4 text-sm sm:px-6">{people.length ? 'No farmer matches this search.' : 'No farmer here has a mobile number on record.'}</p> :
        <ul aria-label="Farmers to text" className="divide-y divide-gov-line text-sm">{found.slice(0, size).map((row) => <li key={row.number} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <span className="min-w-0"><strong className="block">{row.name}</strong><span className="text-gov-muted">{row.barangay}, {row.number}</span>{opened.includes(row.number) && <span className="block font-semibold text-emerald-900">Opened in your text app</span>}</span>
          {phone && (words ? <a className="gov-btn gov-btn-primary min-h-11 shrink-0" aria-label={`Text ${row.name}`} href={textLink(row.number, words, apple)} onClick={() => setOpened((list) => list.includes(row.number) ? list : [...list, row.number])}>Text</a> : <span className="shrink-0 text-gov-muted">Write the text first</span>)}</li>)}</ul>}
      {found.length > size && <button type="button" className="gov-btn gov-btn-secondary m-4" onClick={() => setSize(size + PAGE)}>Show more ({found.length - size} left)</button>}
    </OfficePanel>
    {sent.length > 0 && <details className="rounded-lg border border-gov-line bg-white text-sm"><summary className="cursor-pointer px-4 py-3 font-semibold text-gov-green">Texts sent to many farmers ({sent.length})</summary><ul className="max-h-96 divide-y divide-gov-line overflow-y-auto border-t border-gov-line px-4">{sent.map((row) => <li key={row.id} className="py-3"><span className="block whitespace-pre-line">{row.message}</span><span className="text-gov-muted">{new Date(row.at).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' })}, {row.barangay || 'all barangays'}, {row.people} {row.people === 1 ? 'farmer' : 'farmers'}, by {row.by}</span></li>)}</ul></details>}
    {without.length > 0 && <details className="rounded-lg border border-gov-line bg-white text-sm"><summary className="cursor-pointer px-4 py-3 font-semibold text-gov-green">No mobile number on record ({without.length})</summary><p className="border-t border-gov-line px-4 pt-3">Add the number in Rice Farm Records, then the farmer appears in the list.</p><ul className="max-h-72 space-y-1 overflow-y-auto px-4 py-3">{without.map((name) => <li key={name}>{name}</li>)}</ul></details>}
  </div>;
}
