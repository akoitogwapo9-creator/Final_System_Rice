import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { AidAnswer, AidCategory, AidLine, AidOverview } from '../../data/assistance';
import { Download, FileSignature } from 'lucide-react';
import { ActionMenu } from '../RecordMenus';
import { AID_CATEGORIES, AID_ANSWERS, amountText, answerOf, calm, forToday, partlyReleased, peopleTotals } from '../../data/assistance';
import { matchesWords } from '../../data/aidPriority';
import { farmerKey } from '../../data/officeRegistry';
import type { FarmParcel, PortalTab } from '../../types';
import { aidCall, loadReleases, useBoard } from '../../utils/assistance';
import { saveCsv } from '../../utils/download';
import { printOfficeDocument } from '../../utils/officeDistribution';
import { ScanCard } from '../FarmerCard';
import { OfficeDialog } from '../OfficeDialog';
import { AssessmentForm } from './Assessment';
import { AidCards, aidField, aidLabel, StatusChip } from './parts';

const PAGE = 50;
const REASONS = ['On the approved beneficiary list', 'Lost a crop, with proof', 'Requested and not yet served', 'Technician assessment', 'Other approved reason'];
type Saved = { line: AidLine; quantity: number; receipt: string; recipient: string; id: string; when: string };

function printReceipt(saved: Saved, program: string, season: string, by: string) {
  printOfficeDocument({ title: 'Agricultural Assistance Release Acknowledgment', sections: [{ title: 'Release details', rows: [['Field', 'Details'], ['Transaction ID', saved.id], ['Date', saved.when], ['Farmer', saved.line.name], ['Barangay', saved.line.barangay], ['Farm parcel', saved.line.parcel], ['Program', program], ['Season', season],
    ['Released', `${saved.line.generic}, ${amountText(saved.quantity, saved.line.unit)}`], ['Recommended amount', amountText(saved.line.recommended, saved.line.unit)], ['Approved amount', amountText(saved.line.approved, saved.line.unit)], ['Still to receive', amountText(saved.line.remaining - saved.quantity, saved.line.unit)], ['Receipt', saved.receipt], ['Received by', saved.recipient], ['Recorded by', by]] }], signatories: ['Released by', 'Received by (signature over printed name)'] });
}

function GiveDialog({ line, program, onClose, onSaved }: { line: AidLine; program: string; onClose: () => void; onSaved: (saved: Saved) => void }) {
  const [busy, setBusy] = useState(false), [refused, setRefused] = useState<{ title: string; message: string } | null>(null), [ready, setReady] = useState<{ quantity: number; receipt: string; recipient: string; basis: string; verified: string; safety: string } | null>(null);
  const [earlier, setEarlier] = useState<Awaited<ReturnType<typeof loadReleases>> | null>(null), [lost, setLost] = useState('');
  useEffect(() => { let active = true; loadReleases(line.id).then((rows) => active && setEarlier(rows), () => active && setLost('The earlier releases could not be loaded.')); return () => { active = false; }; }, [line.id]);
  // The same number is sent again after a lost connection, so a release is never saved twice.
  const id = useRef(crypto.randomUUID()), sending = useRef(false);
  const review = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const form = new FormData(event.currentTarget), text = (name: string) => String(form.get(name) || '').trim();
    setRefused(null); setReady({ quantity: Number(text('quantity')), receipt: text('receipt'), recipient: text('recipient'), basis: [text('basis'), text('note')].filter(Boolean).join('. '), verified: String(form.has('verified')), safety: String(form.has('safety')) });
  };
  const save = async () => {
    if (!ready || sending.current) return; const { quantity, receipt, recipient } = ready;
    sending.current = true; setBusy(true); setRefused(null);
    try {
      const answer = await aidCall<{ ok: boolean; title?: string; message?: string }>('aid_release', { request: { id: id.current, allocation: line.id, ...ready } });
      if (answer?.ok) onSaved({ line, quantity, receipt, recipient, id: id.current, when: new Date().toLocaleString('en-PH', { timeZone: 'Asia/Manila' }) });
      else { id.current = crypto.randomUUID(); setRefused({ title: answer?.title || 'CLAIM BLOCKED', message: answer?.message || 'The release was refused.' }); }
    } catch (reason) { setRefused({ title: 'Not saved', message: (reason as Error).message }); }
    finally { sending.current = false; setBusy(false); }
  };
  return <OfficeDialog title={`Give ${line.generic}`} subtitle={`${line.name}, ${line.barangay}`} onClose={onClose}>{ready && <section aria-label="Confirm the release" className="space-y-4 text-sm"><h3 className="text-lg font-bold">Is this correct?</h3><p className="text-base">Give <strong>{amountText(ready.quantity, line.unit)} of {line.generic}</strong> to <strong>{line.name}</strong>.</p>
      <dl className="space-y-1">{([['Received by', ready.recipient], ['Receipt', ready.receipt], ['Program', program], ['Left for this farmer after', amountText(Math.max(0, line.remaining - ready.quantity), line.unit)]] as const).map(([name, value]) => <div key={name} className="flex justify-between gap-4 border-b border-gov-line py-1"><dt className="text-gov-muted">{name}</dt><dd className="text-right font-semibold">{value}</dd></div>)}</dl>
      <p>Only this amount is taken from the stock.</p>{refused && <div role="alert" ref={(node) => node?.scrollIntoView({ block: 'nearest' })} className="rounded-lg border border-red-300 bg-red-50 p-4 text-red-950"><strong className="block text-lg">{refused.title}</strong>{refused.message}</div>}
      <div className="flex flex-wrap gap-2"><button type="button" autoFocus className="gov-btn gov-btn-primary min-h-11" disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Yes, save the release'}</button><button type="button" className="gov-btn gov-btn-secondary" disabled={busy} onClick={() => { setReady(null); setRefused(null); }}>Go back</button></div></section>}
    <form onSubmit={review} hidden={!!ready} className="space-y-4 text-sm">
    <dl className="grid grid-cols-2 gap-3 rounded-lg bg-gov-green-soft p-3 sm:grid-cols-4">{([['Recommended', line.recommended], ['Approved', line.approved], ['Released', line.received], ['Remaining', line.remaining]] as const).map(([name, value]) => <div key={name}><dt>{name}</dt><dd className="text-lg font-bold tabular-nums">{amountText(value, line.unit)}</dd></div>)}</dl>
    <p>How the amount was computed: {line.calculation}. Program: {program}.{line.adjusted && ` Lowered: ${line.adjusted}.`}</p>
    <div><strong>Earlier releases</strong>{lost ? <p role="alert" className="text-red-800">{lost}</p> : !earlier ? <p>Loading…</p> : !earlier.length ? <p className="text-gov-muted">None yet from this approved amount.</p> : <ul>{earlier.map((entry) => <li key={entry.id}>{new Date(entry.recorded_at).toLocaleDateString('en-PH', { timeZone: 'Asia/Manila' })}: {amountText(entry.quantity, entry.unit)}, receipt {entry.acknowledgment}, by {entry.recorded_by}</li>)}</ul>}</div>
    {line.can_give < line.remaining && <p className="rounded bg-amber-50 p-3 text-amber-950">Only {amountText(line.can_give, line.unit)} can be given now. The rest stays approved.</p>}
    <div className="grid gap-4 sm:grid-cols-2">
      <label className={aidLabel}>Quantity ({amountText(2, line.unit).slice(2)})<input name="quantity" required type="number" min="0.001" step="any" max={line.can_give} defaultValue={line.can_give} inputMode="decimal" className={aidField} /></label>
      <label className={aidLabel}>Number on the signed receipt<input name="receipt" required minLength={3} maxLength={100} className={aidField} /></label>
      <label className={aidLabel}>Who received it?<input name="recipient" required minLength={2} maxLength={160} defaultValue={line.name} className={aidField} /></label>
      <label className={aidLabel}>Why this farmer?<select name="basis" required defaultValue={line.category === 'Pesticide' ? REASONS[3] : REASONS[0]} className={aidField}>{REASONS.map((reason) => <option key={reason}>{reason}</option>)}</select></label>
      <label className={`${aidLabel} sm:col-span-2`}>Note (optional)<input name="note" maxLength={300} className={aidField} /></label></div>
    {line.category === 'Pesticide' && <label className="flex gap-2 rounded-lg bg-amber-50 p-3 font-semibold text-amber-950"><input name="safety" required type="checkbox" /> I explained the product label, the safe amount, the protective clothes and the days to wait before harvest.</label>}
    <label className="flex gap-2 font-semibold"><input name="verified" required type="checkbox" /> The farmer received it and signed the receipt.</label>
    <button className="gov-btn gov-btn-primary min-h-11">Check before saving</button></form></OfficeDialog>;
}

/** Everyone on the approved lists of one program, and what each may still receive. */
export function GiveAssistance({ data, parcels, focus, programId, onProgram, isAdmin, by, onOpen, onHistory, onChanged }: { data: AidOverview; parcels: FarmParcel[]; focus: string; programId: string; onProgram: (id: string) => void; isAdmin: boolean; by: string; onOpen: (tab: PortalTab) => void; onHistory: (parcel: FarmParcel) => void; onChanged: () => Promise<void> }) {
  const programs = data.programs.filter((program) => !program.cash && (program.status === 'Active' || program.status === 'Temporarily Out of Stock'));
  const program = programs.find((item) => item.id === programId) || programs.find((item) => item.items.length) || programs[0];
  const board = useBoard(program?.id || '');
  // Seed comes first. The other kinds are one click away.
  const [kind, setCategory] = useState<AidCategory | '' | null>(null), [status, setStatus] = useState<AidAnswer | 'Partially released' | ''>(''), [place, setPlace] = useState(''), [item, setItem] = useState(''), [query, setQuery] = useState(''), [size, setSize] = useState(PAGE);
  const [giving, setGiving] = useState<AidLine | null>(null), [visit, setVisit] = useState(false), [saved, setSaved] = useState<Saved | null>(null);
  const category = kind ?? (program?.items.some((entry) => entry.category === 'Seed') ? 'Seed' : '');
  const notice = useRef<HTMLDivElement>(null);
  useEffect(() => { const parcel = parcels.find((entry) => entry.tagNumber === focus); if (parcel) { setQuery(parcel.raiserName); setStatus(''); setPlace(''); } }, [focus]);
  useEffect(() => { if (saved) notice.current?.scrollIntoView({ block: 'center' }); }, [saved]);
  useEffect(() => { setSize(PAGE); }, [category, status, place, item, query, program?.id]);
  const byKind = useMemo(() => board.lines.filter((line) => (!category || line.category === category) && (!item || line.item === item)), [board.lines, category, item]);
  const shown = forToday(byKind).filter((line) => (!place || line.barangay === place) && (!status || (status === 'Partially released' ? partlyReleased(line) : answerOf(line) === status)) && matchesWords(`${line.name} ${line.barangay} ${line.parcel}`, query));
  const others = query.trim() && category ? board.lines.filter((line) => line.category !== category && line.remaining > 0 && matchesWords(`${line.name} ${line.barangay} ${line.parcel}`, query)) : [];
  const items = (program?.items || []).filter((entry) => !category || entry.category === category);
  const pesticides = (program?.items || []).filter((entry) => entry.category === 'Pesticide');
  const rows = () => [['Farmer', 'Barangay', 'Area (ha)', 'Item', 'Recommended', 'Approved', 'Released', 'Remaining', 'Unit', 'Status', 'Note', 'Last release'], ...shown.map((line) => [line.name, line.barangay, line.area ?? '', line.generic, line.recommended, line.approved, line.received, line.remaining, line.unit, line.status, line.reason, line.last_release?.slice(0, 10) || ''])];
  const people = peopleTotals(byKind);
  const parcelOf = (line: AidLine) => parcels.find((parcel) => parcel.tagNumber === line.parcel);
  if (!programs.length) return <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-950"><p><strong className="block">No program is open, so nothing can be given yet.</strong>{isAdmin ? 'Open one in Programs first.' : 'Ask the Central Admin to open one.'}</p>{isAdmin && <button type="button" className="gov-btn gov-btn-primary" onClick={() => onOpen('aid_programs')}>Go to Programs</button>}</div>;
  return <div className="space-y-5">
    {saved && <div ref={notice} role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-emerald-950"><strong>Saved. {saved.line.name} received {amountText(saved.quantity, saved.line.unit)} of {saved.line.generic}.</strong><button type="button" className="gov-btn gov-btn-secondary" onClick={() => printReceipt(saved, program.title, program.season, by)}>Print receipt</button></div>}
    <div className="flex flex-wrap items-end gap-3">
      <label className={`${aidLabel} w-full max-w-md`}>What are you giving?<select value={program.id} onChange={(event) => { onProgram(event.target.value); setItem(''); setCategory(null); setSaved(null); }} className={`${aidField} !text-base`}>{programs.map((entry) => <option key={entry.id} value={entry.id}>{entry.title}, {entry.cycle || entry.season}{entry.items.length ? '' : ' (items not set)'}</option>)}</select></label>
      <div role="group" aria-label="Kind of assistance" className="flex flex-wrap gap-2">{(['', ...AID_CATEGORIES] as const).map((value) => <button key={value} type="button" aria-pressed={category === value} className={`gov-btn ${category === value ? 'gov-btn-primary' : 'gov-btn-secondary'}`} onClick={() => { setCategory(value); setItem(''); }}>{value || 'All'}</button>)}</div>
      {pesticides.length > 0 && category !== 'Seed' && category !== 'Fertilizer' && <button type="button" className="gov-btn gov-btn-secondary" onClick={() => setVisit(true)}>Record a pest assessment</button>}</div>
    {!program.items.length ? <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">This older program has no approved items and rates yet, so nothing can be given from it. {isAdmin ? <button type="button" className="font-semibold underline" onClick={() => onOpen('aid_programs')}>Edit it in Programs</button> : 'Ask the Central Admin to add them.'}</p> : <>
      <ul aria-label="Stock of this program" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{items.map((entry) => { const free = Number(entry.usable) - Number(entry.reserved); return <li key={entry.id}><button type="button" aria-pressed={item === entry.id} onClick={() => setItem(item === entry.id ? '' : entry.id)} className={`w-full cursor-pointer rounded-lg border p-3 text-left text-sm ${item === entry.id ? 'border-gov-green bg-gov-green-soft' : 'border-gov-line bg-white hover:border-gov-green'}`}>
        <strong className="block text-base">{entry.generic}</strong><span className="text-gov-muted">{entry.category}</span><span className={`block font-semibold ${free <= 0 && !Number(entry.reserved) ? 'text-red-800' : ''}`}>{free > 0 && `${amountText(free, entry.unit)} available`}{free > 0 && Number(entry.reserved) > 0 && ', '}{Number(entry.reserved) > 0 ? `${amountText(entry.reserved, entry.unit)} reserved by name` : free <= 0 && 'No stock now'}</span></button></li>; })}</ul>
      {board.loaded && board.lines.length > 0 && <p aria-label="Summary" className="text-base"><strong>{people.ready} {people.ready === 1 ? 'farmer' : 'farmers'} can receive now.</strong> {people.waiting} waiting, {people.finished} fully released{people.stopped > 0 && `, ${people.stopped} cannot receive`}.</p>}
      {program.status !== 'Active' && <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">This program is temporarily out of stock. The farmers keep their place and amount.</p>}
      <section aria-label="Approved farmers" className="rounded-lg border border-gov-line bg-white">
        <div className="flex flex-wrap items-end gap-3 border-b border-gov-line p-4">
          <label className={`${aidLabel} min-w-52 flex-1`}>Find a farmer<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} className={aidField} /></label>
          <label className={aidLabel}>Barangay<select value={place} onChange={(event) => setPlace(event.target.value)} className={aidField}><option value="">All</option>{[...new Set(board.lines.map((line) => line.barangay))].sort().map((name) => <option key={name}>{name}</option>)}</select></label>
          <label className={aidLabel}>Status<select value={status} onChange={(event) => setStatus(event.target.value as typeof status)} className={aidField}><option value="">All</option>{[...AID_ANSWERS, 'Partially released'].map((name) => <option key={name}>{name}</option>)}</select></label>
          <ScanCard parcels={parcels} onFound={(parcel) => { setQuery(parcel.raiserName); setStatus(''); setPlace(''); }} />
          {shown.length > 0 && <ActionMenu label="Print and export" className="gov-btn gov-btn-secondary min-h-11" groups={[{ items: [{ label: 'Export CSV', icon: Download, onSelect: () => saveCsv('assistance-list', rows()) }, { label: 'Print signing sheet', icon: FileSignature, onSelect: () => printOfficeDocument({ title: 'Assistance Signing Sheet', landscape: true, sections: [{ title: `${program.title}, ${program.cycle || program.season}`, rows: [['No.', 'Farmer', 'Barangay', 'Item', 'Can receive', 'Receipt no.', 'Signature'], ...shown.filter((line) => line.can_give > 0).map((line, index) => [index + 1, line.name, line.barangay, line.generic, amountText(line.can_give, line.unit), '', ''])] }], signatories: ['Released by', 'Witnessed by', 'Noted by the Municipal Agriculturist'] }) }] }]}>Print and export</ActionMenu>}</div>
        {board.error && <p role="alert" className="p-4 text-sm font-semibold text-red-800">{board.error} <button type="button" className="underline" onClick={() => void board.reload()}>Try again</button></p>}
        {others.length > 0 && <p role="status" className="flex flex-wrap items-center gap-3 border-b border-gov-line bg-amber-50 p-3 text-sm text-amber-950">Also approved for this search: {[...new Set(others.map((line) => line.generic))].join(', ')}.<button type="button" className="font-semibold underline" onClick={() => setCategory('')}>Show all kinds</button></p>}
        {!board.loaded ? <p role="status" className="p-4 text-sm">Loading the approved list…</p> : !shown.length ? <p className="p-4 text-sm">{query.trim() ? 'No approved farmer matches. A farmer who is not listed here is not on the approved list of this program.' : board.lines.length ? 'No farmer has this status.' : 'No list is approved yet.'}{isAdmin && !board.lines.length && ' Open Programs and approve the list.'}</p> :
          <div className="overflow-x-auto"><table aria-label="Approved farmers" className="stack-table w-full min-w-[900px] text-left text-sm"><thead className="bg-slate-100"><tr>{['Farmer', 'Item', 'Approved', 'Released', 'Remaining', 'Status', ''].map((name) => <th key={name} scope="col" className="p-3">{name || <span className="sr-only">Action</span>}</th>)}</tr></thead>
            <tbody>{shown.slice(0, size).map((line) => { const farm = parcelOf(line); return <tr key={line.id} className="border-t border-gov-line align-top">
              <td className="p-3">{farm ? <button type="button" title="See what this farmer received" className="cursor-pointer text-left font-bold text-gov-green underline" onClick={() => onHistory(farm)}>{line.name}</button> : <strong>{line.name}</strong>}<span className="block text-gov-muted">{line.barangay}{line.area !== null && `, ${line.area} ha`}</span></td>
              <td className="p-3">{line.generic}<span className="block text-gov-muted">{line.category}</span></td>
              <td data-label="Approved" className="p-3 tabular-nums" title={line.calculation}>{amountText(line.approved, line.unit)}{line.approved < line.recommended && <span className="block text-gov-muted">of {amountText(line.recommended, line.unit)} recommended</span>}</td><td data-label="Released" className="p-3 tabular-nums">{amountText(line.received, line.unit)}{line.last_release && <span className="block text-gov-muted">{new Date(line.last_release).toLocaleDateString('en-PH', { timeZone: 'Asia/Manila' })}</span>}</td><td data-label="Remaining" className="p-3 font-semibold tabular-nums">{amountText(line.remaining, line.unit)}</td>
              <td className="max-w-72 p-3"><StatusChip line={line} />{line.reason && <span className="mt-1 block">{calm(line.reason)}</span>}</td>
              <td className="stack-action p-3 text-right"><button type="button" className="gov-btn gov-btn-primary" disabled={line.can_give <= 0} title={line.can_give <= 0 ? line.reason : undefined} aria-label={`Give ${line.generic} to ${line.name}`} onClick={() => { setSaved(null); setGiving(line); }}>Give</button></td></tr>; })}</tbody></table></div>}
        {shown.length > size && <div className="border-t border-gov-line p-4 text-sm"><button type="button" className="gov-btn gov-btn-secondary" onClick={() => setSize(size + PAGE)}>Show more ({shown.length - size} left)</button></div>}
      </section></>}
    {giving && <GiveDialog line={giving} program={program.title} onClose={() => setGiving(null)} onSaved={(value) => { setSaved(value); setGiving(null); void Promise.all([board.reload(), onChanged()]); }} />}
    {visit && <AssessmentForm items={pesticides} parcels={parcels} initial={parcels.find((parcel) => farmerKey(parcel) && parcel.tagNumber === focus) || null} onClose={() => setVisit(false)} />}
  </div>;
}
