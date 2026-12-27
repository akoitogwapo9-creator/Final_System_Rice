import { useMemo, useState } from 'react';
import { textLink, textList, textParts } from '../data/farmerTexts';
import type { FarmParcel } from '../types';
import { OfficePanel, OFFICE_INPUT_CLASS, OFFICE_SELECT_CLASS } from './OfficeFormPrimitives';

const PAGE = 50;
const agent = typeof navigator === 'undefined' ? '' : navigator.userAgent;
const apple = /iPhone|iPad|iPod/i.test(agent), phone = apple || /Android/i.test(agent);

/** Texts go out from the phone of the staff, with its own load. The page never says a text was sent, because it cannot know. */
export function TextFarmers({ parcels }: { parcels: FarmParcel[] }) {
  const [message, setMessage] = useState('');
  const [barangay, setBarangay] = useState('');
  const [query, setQuery] = useState('');
  const [opened, setOpened] = useState<string[]>([]);
  const [size, setSize] = useState(PAGE);
  const [note, setNote] = useState('');
  const places = useMemo(() => [...new Set(parcels.map((row) => row.barangay))].filter(Boolean).sort(), [parcels]);
  const { people, without } = useMemo(() => textList(parcels, barangay), [parcels, barangay]);
  const found = people.filter((row) => !query.trim() || `${row.name} ${row.barangay} ${row.number}`.toLowerCase().includes(query.trim().toLowerCase()));
  const words = message.trim(), parts = textParts(words);
  const copy = async (text: string, done: string) => { try { await navigator.clipboard.writeText(text); setNote(done); } catch { setNote('Could not copy. Select the text and copy it by hand.'); } };
  return <div className="space-y-6">
    <OfficePanel title="Write the text"><div className="space-y-4 text-sm">
      <label className="block font-semibold">Text to the farmers<textarea rows={4} maxLength={600} value={message} onChange={(event) => { setMessage(event.target.value); setOpened([]); setNote(''); }} placeholder="Write who it is from, what it is about, the day and the place." className={`${OFFICE_INPUT_CLASS} mt-1 !text-base`} /></label>
      <p className="text-gov-muted">{words ? `${words.length} letters. Counts as ${parts} ${parts === 1 ? 'text' : 'texts'} for each farmer.` : 'A text of up to 160 letters costs the least.'}</p></div></OfficePanel>
    <OfficePanel title={`Farmers to text (${found.length})`} subtitle="One line per mobile number. A farmer with several farms gets one text." noPadding>
      <div className="space-y-4 border-b border-gov-line p-4 text-sm sm:px-6">
        <div className="grid gap-4 sm:grid-cols-2"><label className="block font-semibold">Barangay<select value={barangay} onChange={(event) => { setBarangay(event.target.value); setSize(PAGE); }} className={`${OFFICE_SELECT_CLASS} mt-1`}><option value="">All barangays</option>{places.map((name) => <option key={name}>{name}</option>)}</select></label>
          <label className="block font-semibold">Find a farmer<input type="search" value={query} onChange={(event) => { setQuery(event.target.value); setSize(PAGE); }} className={`${OFFICE_INPUT_CLASS} mt-1`} /></label></div>
        <p className="rounded-lg bg-amber-50 p-3 text-amber-950">{phone ? 'Click Text beside a farmer. Your text app opens with the words ready, and you press send. It uses the load of this phone.' : 'Texts are sent from a phone. Open this page on your phone to text farmers one by one, or copy the numbers and the text for your own texting app.'}</p>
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
    {without.length > 0 && <details className="rounded-lg border border-gov-line bg-white text-sm"><summary className="cursor-pointer px-4 py-3 font-semibold text-gov-green">No mobile number on record ({without.length})</summary><p className="border-t border-gov-line px-4 pt-3">Add the number in Rice Farm Records, then the farmer appears in the list.</p><ul className="max-h-72 space-y-1 overflow-y-auto px-4 py-3">{without.map((name) => <li key={name}>{name}</li>)}</ul></details>}
  </div>;
}
