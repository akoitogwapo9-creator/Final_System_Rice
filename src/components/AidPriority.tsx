import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { useApp } from '../context/AppContext';
import { farmerAid, matchesWords, dayText } from '../data/aidPriority';
import type { AidLevel, AidSources, AidStatus } from '../data/aidPriority';
import { aidRules, priorityRules } from '../data/aidRules';
import type { AidRules, ChangeAction, PriorityChange } from '../data/aidRules';
import type { Allocated } from '../data/allocation';
import { distributionBoard } from '../data/distributionBoard';
import { loadDistribution, printOfficeDocument } from '../utils/officeDistribution';
import type { DistributionEntry, StockItem } from '../utils/officeDistribution';
import { savePriorityChange } from '../utils/priorityChanges';
import type { FarmParcel, GovernmentSubsidyProgram } from '../types';
import { ListApproval } from './ListApproval';
import { AidRulesForm, rulesInWords } from './AidRulesForm';
import { amountText, DistributionSummary } from './DistributionSummary';
import { OfficeModalHeader, OfficePanel, OFFICE_INPUT_CLASS } from './OfficeFormPrimitives';
import { saveCsv } from '../utils/download';

const tone: Record<AidStatus, string> = {
  Suggested: 'bg-emerald-800 text-white', Waiting: 'bg-slate-100 text-slate-800',
  'Check first': 'bg-amber-100 text-amber-950', Received: 'bg-sky-50 text-sky-900', 'Not eligible': 'bg-red-50 text-red-900'
};
const levelTone: Record<AidLevel, string> = { High: 'bg-emerald-100 text-emerald-950', Medium: 'bg-lime-100 text-lime-950', Low: 'bg-slate-100 text-slate-800', 'For verification': 'bg-amber-100 text-amber-950', Ineligible: 'bg-red-50 text-red-900' };
const LEVELS = Object.keys(levelTone) as AidLevel[];
const views: [AidStatus | '', string, string][] = [
  ['Suggested', 'Give first', 'The stock can serve these farmers now.'],
  ['Waiting', 'Next in line', 'Serve these farmers when more stock arrives.'],
  ['Check first', 'Check first', 'Something in the record needs an answer before anything is given.'],
  ['Received', 'Already received', 'Already served by this program. Do not give again.'],
  ['Not eligible', 'Not eligible', 'Does not meet the rules of this program, or was taken off the list.'],
  ['', 'Everyone', 'All farmers covered by this program.']
];
const statusName = (status: AidStatus) => views.find(([value]) => value === status)![1];
const AREAS: [string, string, (area: number) => boolean][] = [['', 'Any size', () => true], ['a', 'Up to 0.5 ha', (area) => area <= 0.5], ['b', 'Over 0.5 to 1 ha', (area) => area > 0.5 && area <= 1], ['c', 'Over 1 to 3 ha', (area) => area > 1 && area <= 3], ['d', 'Over 3 ha', (area) => area > 3]];
const ACTIONS: [ChangeAction, string, string][] = [
  ['First', 'Serve first', 'Moves the farmer to the top.'], ['Last', 'Serve last', 'Moves the farmer below the others who are waiting.'], ['Exclude', 'Take off this list', 'The farmer cannot receive from this program.'],
  ['Rules', 'Follow the rules again', 'Removes an earlier manual place.'], ['Verified', 'I checked the record', 'Clears the “Check first” note, such as a very large farm area.']];
const actionName = (action: ChangeAction) => ACTIONS.find(([value]) => value === action)![1];
const day = (time: string) => { const at = new Date(time); return Number.isNaN(at.getTime()) ? time : at.toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' }); };

const saved = (id: string) => { try { return localStorage.getItem('silago_most_' + id) || ''; } catch { return ''; } };

function Dialog({ title, subtitle, onClose, children }: { title: string; subtitle?: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => { box.current?.showModal(); }, []);
  return <dialog ref={box} aria-label={title} onClose={onClose} className="m-auto max-h-[92vh] w-[calc(100vw-1.5rem)] max-w-2xl overflow-y-auto rounded-lg border border-gov-line bg-white p-0 text-gov-ink shadow-xl backdrop:bg-slate-900/55">
    <OfficeModalHeader title={title} subtitle={subtitle} onClose={onClose} /><div className="p-4 sm:p-5">{children}</div></dialog>;
}

export function AidPriority({ program, picker, parcels, sources, stock, changes, ready, ledgerError, onRules, onChanged, onRelease, onHistory }: {
  program: GovernmentSubsidyProgram;
  picker: ReactNode;
  parcels: FarmParcel[];
  sources: AidSources;
  stock: StockItem[];
  changes: PriorityChange[];
  /** False until the table for manual changes exists. */
  ready: boolean;
  ledgerError: boolean;
  onRules: (rules: AidRules) => void;
  onChanged: () => Promise<void>;
  onRelease: (program: string, parcel: string) => void;
  onHistory: (parcel: FarmParcel) => void;
}) {
  const [most, setMost] = useState(() => saved(program.id));
  useEffect(() => { try { localStorage.setItem('silago_most_' + program.id, most); } catch {} }, [program.id, most]);
  // The list stays closed until someone clicks Prioritize, here or beside a program.
  const [open, setOpen] = useState(() => { try { return sessionStorage.getItem('silago_prioritize') === program.id; } catch { return false; } });
  useEffect(() => { try { sessionStorage.removeItem('silago_prioritize'); } catch {} }, []);
  const [status, setStatus] = useState<AidStatus | ''>('Suggested');
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [barangay, setBarangay] = useState('');
  const [level, setLevel] = useState<AidLevel | ''>('');
  const [area, setArea] = useState('');
  const [past, setPast] = useState('');
  const [editing, setEditing] = useState(false);
  const [changing, setChanging] = useState<Allocated | null>(null);
  const [action, setAction] = useState<ChangeAction>('First');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const rules = aidRules(program.rules);
  const limit = most.trim() === '' ? null : Number(most);
  const board = useMemo(() => distributionBoard({ program, parcels, stock, changes, limit, ...sources }), [program, parcels, stock, changes, limit, sources]);
  const { rows, unit, totals, barangays } = board;
  const count = (value: AidStatus) => rows.filter((row) => row.status === value).length;
  const inArea = AREAS.find(([value]) => value === area)![2];
  const visible = rows.map((row, index) => ({ ...row, rank: index + 1 })).filter((row) => (!status || row.status === status) && (!barangay || row.parcel.barangay === barangay) && (!level || row.level === level) && inArea(row.areaHa) &&
    (!past || (past === 'none') === !row.before) && matchesWords(`${row.parcel.raiserName} ${row.parcel.barangay} ${row.parcel.swineNameOrId}`, query));
  const filtered = !!(barangay || level || area || past || query);
  const own = changes.filter((change) => change.program_id === program.id);
  const given = (row: Allocated) => row.status === 'Received' ? board.received.find((item) => item.key === row.key)?.items.map((item) => item.text).join('; ') || 'Received' : row.amount === null ? row.stop ? 'After checking' : program.defaultQuantity : amountText(row.amount, unit || 'units');
  const before = (row: Allocated) => row.before ? `${row.before} ${row.before === 1 ? 'time' : 'times'}${row.lastDate ? ', last ' + row.lastDate : ''}` : 'None';
  const why = (row: Allocated) => [row.change && `${actionName(row.change.action)}, by ${row.change.changed_by} on ${day(row.change.changed_at)}: ${row.change.reason}`, row.verified && `Record checked by ${row.verified.changed_by} on ${day(row.verified.changed_at)}: ${row.verified.reason}`, ...row.reasons, row.spare && 'Served from what another barangay did not need'].filter(Boolean).join('. ') + '.';
  const heads = ['Rank', 'Priority', 'Farmer', 'Barangay', 'Farm area (ha)', 'Previous assistance', 'Recommended', 'Status', 'Points', 'Reason', 'Check first', 'Draw number'];
  const cells = (list: (Allocated & { rank: number })[]) => list.map((row) => [row.rank, row.level, row.parcel.raiserName, row.parcel.barangay, row.areaHa.toFixed(2), before(row), given(row), statusName(row.status), row.score, why(row), row.hold, row.draw]);
  const shareRows = barangays.map((row) => [row.name, row.eligible, row.received, row.fair, row.released, row.planned]);
  const shareHeads = ['Barangay', 'Eligible farmers', 'Served', `Fair share (${unit || 'farmers'})`, 'Already given', 'Recommended now'];

  if (ledgerError) return <OfficePanel title="Who to prioritize">{picker}<p role="alert" className="mt-4 text-sm text-red-800">Past releases or the stock could not be loaded, so the list would be wrong. Check the connection and open this page again.</p></OfficePanel>;

  const print = () => {
    try {
      printOfficeDocument({
        title: 'Proposed Distribution List for MAO Review', landscape: true,
        sections: [
          { title: `${program.title}, ${program.season}. ${totals.served} of ${totals.eligible} eligible farmers served`, rows: [shareHeads, ...shareRows] },
          { title: 'Recommended farmers', rows: [heads.filter((_, index) => index !== 7 && index !== 10), ...cells(rows.map((row, index) => ({ ...row, rank: index + 1 })).filter((row) => row.status === 'Suggested')).map((row) => row.filter((_, index) => index !== 7 && index !== 10))] },
          { title: 'Rules of this program', rows: [['Rule', 'Set to'], ...rulesInWords(rules, unit)] },
          { title: 'Points', rows: [['Rule', 'Most points', 'Basis'], ...priorityRules(rules.points)] },
          { title: 'Changes made by hand', rows: [['Date', 'Farmer', 'Change', 'Reason', 'Changed by'], ...(own.length ? own.map((change) => [day(change.changed_at), change.farmer_name || change.parcel_id, actionName(change.action), change.reason, change.changed_by]) : [['None', '', '', '', '']])] }
        ],
        signatories: ['Prepared by', 'Verified by', 'Approved by the Municipal Agriculturist']
      });
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'The list could not be printed.'); }
  };
  const saveChange = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const reason = String(new FormData(event.currentTarget).get('reason') || '').trim();
    if (!changing) return;
    if (reason.length < 10) { setProblem('Write a reason of at least 10 letters, so others can understand it later.'); return; }
    setBusy(true); setProblem('');
    try { await savePriorityChange({ program_id: program.id, parcel_id: changing.parcel.tagNumber, action, reason }); await onChanged(); setChanging(null); }
    catch (failure) { setProblem(failure instanceof Error ? failure.message : 'The change was not saved. Try again.'); }
    finally { setBusy(false); }
  };
  const startChange = (row: Allocated) => { setProblem(''); setAction(row.status === 'Check first' ? 'Verified' : row.change ? 'Rules' : 'First'); setChanging(row); };
  const select = (name: string, value: string, set: (value: string) => void, options: (readonly [string, string])[]) => <label className="block text-sm font-semibold">{name}<select value={value} onChange={(event) => set(event.target.value)} className={`${OFFICE_INPUT_CLASS} mt-1 !text-sm`}>{options.map(([id, text]) => <option key={id} value={id}>{text}</option>)}</select></label>;
  const canGive = program.status === 'Active' && program.category !== 'Cash / Voucher';

  return <div className="space-y-6">
    {program.status !== 'Active' && <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">{program.status === 'Completed' ? 'This program is finished. You can review the list, but no one can receive from it.' : 'This program is not open yet. You can prepare the list now. Open it in Programs when giving starts.'}</p>}
    {program.status === 'Active' && program.category === 'Cash / Voucher' && <p role="status" className="rounded-lg border border-gov-line bg-white p-4 text-sm">Record cash releases in Programs. Give is for items from the stock.</p>}
    <OfficePanel title="What are you giving?">
      <div className="grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">{picker}
        <label className="block text-sm font-semibold">{unit ? 'Most farmers to serve now (optional)' : 'How many farmers can be served?'}
          <input type="number" min="0" step="1" inputMode="numeric" value={most} placeholder={unit ? 'As many as the stock allows' : 'Everyone'} onChange={(event) => setMost(event.target.value)} className={`${OFFICE_INPUT_CLASS} mt-1 block !py-2.5 !text-base`} /></label></div>
      <p className="mt-3 text-sm text-gov-muted">Rate: {program.defaultQuantity}. {rules.maxPerFarmer ? `At most ${amountText(rules.maxPerFarmer, unit || 'units')} for one farmer. ` : ''}{rules.shareBy === 'none' ? 'One list for the whole town.' : 'Each barangay gets a fair share.'}</p>
      <div className="mt-4 flex flex-wrap gap-2">{!open && <button type="button" className="gov-btn gov-btn-primary min-h-11 text-base" onClick={() => setOpen(true)}>Prioritize</button>}
        <button type="button" className="gov-btn gov-btn-secondary" onClick={() => setEditing(true)}>Change the rules</button></div>
    </OfficePanel>
    {open && <>
      <DistributionSummary board={board} />
      <p role="status" className={`rounded-lg p-4 text-sm ${unit && !totals.onHand ? 'bg-amber-50 text-amber-950' : 'bg-gov-green-soft'}`}>{unit && board.onHand === null ? <><strong>No stock is recorded in {unit === 'bag' || unit === 'pack' ? unit + 's' : unit} for this program.</strong> Add the delivery in Stock and this list will show who can be served.</> :
        unit && !totals.onHand ? <><strong>The stock is empty.</strong> The order below is ready for the next delivery.</> :
        <><strong>If you follow this list, {count('Suggested')} {count('Suggested') === 1 ? 'farmer receives' : 'farmers receive'} {unit ? `${amountText(totals.planned, unit)}.` : 'this assistance.'}</strong>{totals.remaining !== null && ` ${amountText(totals.remaining, unit)} ${totals.remaining === 1 ? 'stays' : 'stay'} in stock.`} Nothing is released until you save each farmer in Give.</>}</p>
      <details className="rounded-lg border border-gov-line bg-white p-4 text-sm sm:p-5"><summary className="cursor-pointer font-semibold text-gov-green">Does each barangay get its fair share?</summary>
        <p className="mt-2 max-w-[75ch]">The fair share counts everything this program has given and still has in stock. A barangay that cannot use its share leaves it to the next farmers in the whole list.</p>
        <div className="mt-2 overflow-x-auto"><table aria-label="Share of each barangay" className="w-full min-w-[600px] text-left"><thead><tr>{shareHeads.map((name) => <th key={name} scope="col" className="p-2">{name}</th>)}</tr></thead>
          <tbody>{shareRows.map(([name, ...values]) => <tr key={name} className="border-t border-gov-line"><th scope="row" className="p-2 font-semibold">{name}</th>{values.map((value, index) => <td key={index} className="p-2 tabular-nums">{value}</td>)}</tr>)}</tbody></table></div></details>
      <OfficePanel title="Farmers in order of need" subtitle="A suggestion only. The MAO makes the final decision." noPadding
        rightContent={<><button type="button" className="gov-btn gov-btn-secondary" disabled={!visible.length} onClick={() => saveCsv('silago-priority-list', [heads, ...cells(visible)])}>Export CSV</button><button type="button" className="gov-btn gov-btn-secondary" disabled={!rows.length} onClick={print}>Print the list for approval</button></>}>
        <div className="space-y-4 border-b border-gov-line p-4">
          {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by status">{views.filter(([value]) => value !== 'Not eligible' || count('Not eligible') > 0).map(([value, label]) =>
            <button key={label} type="button" aria-pressed={status === value} onClick={() => setStatus(value)} className={`gov-btn ${status === value ? 'gov-btn-primary' : 'gov-btn-secondary'}`}>{label} {value ? count(value) : rows.length}</button>)}</div>
          <p className="text-sm">{views.find(([value]) => value === status)?.[2]}</p>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5"><label className="col-span-2 block text-sm font-semibold lg:col-span-1">Find a farmer
            <input type="search" value={query} onChange={(event) => { setQuery(event.target.value); if (event.target.value) setStatus(''); }} className={`${OFFICE_INPUT_CLASS} mt-1 !text-sm`} /></label>
            {select('Barangay', barangay, setBarangay, [['', 'All barangays'], ...barangays.map((row) => [row.name, row.name] as const)])}
            {select('Priority', level, (value) => setLevel(value as AidLevel | ''), [['', 'Any priority'], ...LEVELS.map((name) => [name, name] as const)])}
            {select('Farm area', area, setArea, AREAS.map(([id, text]) => [id, text] as const))}
            {select('Assistance before', past, setPast, [['', 'Any'], ['none', 'Never received'], ['some', 'Received before']])}</div>
          <details className="text-sm"><summary className="cursor-pointer font-semibold text-gov-green">How is the order decided?</summary>
            <ol className="mt-2 max-w-[75ch] list-decimal space-y-1 pl-5"><li><strong>High</strong> comes first: nothing received in the last {rules.periodMonths} months. <strong>Medium</strong>: one or two other kinds of assistance. <strong>Low</strong>: the same input, or more than two releases.</li>
              <li>Inside each level, the farmer with more points goes first.</li><li>Equal points: the farmer who waited longer, then the one with fewer releases.</li><li>Still equal: the lowest draw number. The number is made from the program and the farmer record, so it cannot be redrawn, and it is in the CSV and the printed list.</li>
              {rules.shareBy !== 'none' && <li>High and Medium farmers are served from their own barangay’s share. What is left goes to the next farmers in the whole list.</li>}</ol>
            <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[520px] text-left"><thead><tr>{['Rule', 'Up to', 'Points given'].map((label) => <th key={label} scope="col" className="p-2">{label}</th>)}</tr></thead>
              <tbody>{priorityRules(rules.points).map(([rule, points, basis]) => <tr key={rule} className="border-t border-gov-line"><td className="p-2 font-semibold">{rule}</td><td className="p-2 tabular-nums">{points}</td><td className="p-2">{basis}</td></tr>)}</tbody></table></div>
            <p className="mt-2">Name, sex, age and personal connections never add points.</p></details>
          {own.length > 0 && <details className="text-sm"><summary className="cursor-pointer font-semibold text-gov-green">Changes made by hand ({own.length})</summary>
            <ul className="mt-2 divide-y divide-gov-line">{[...own].reverse().map((change) => <li key={change.id} className="py-2"><strong>{change.farmer_name || change.parcel_id}</strong>: {actionName(change.action)}. {change.reason}<span className="block text-gov-muted">{change.changed_by}, {day(change.changed_at)}</span></li>)}</ul></details>}
        </div>
        {!visible.length ? <p className="p-4 text-sm">{filtered ? 'No farmer matches. Clear a filter or choose Everyone.' : 'No farmer is in this group.'}</p> : <div className="max-h-[75vh] overflow-auto"><table aria-label="Farmers in order of need" className="w-full text-left text-sm lg:min-w-[980px]">
          <thead className="sticky top-0 z-10 bg-slate-100"><tr>{['Priority', 'Farmer', 'Barangay', 'Farm area', 'Previous assistance', 'Recommended', 'Status', ''].map((label, index) => <th key={index} scope="col" className={`p-3 ${index > 1 && index < 7 ? 'hidden lg:table-cell' : ''}`}>{label || <span className="sr-only">Action</span>}</th>)}</tr></thead>
          <tbody>{visible.map((row) => <tr key={row.key} className="border-t border-gov-line align-top">
            <td className="p-3"><strong className="block text-lg tabular-nums">{row.rank}</strong><span className={`mt-1 inline-block rounded px-2 py-0.5 font-semibold ${levelTone[row.level]}`}>{row.level}</span><span className="mt-1 block whitespace-nowrap text-gov-muted">{row.score} points</span></td>
            <td className="p-3 lg:max-w-sm"><button type="button" title="See what this farmer received" className="cursor-pointer text-left font-bold text-gov-green underline" onClick={() => onHistory(row.parcel)}>{row.parcel.raiserName}</button>
              <span className="block text-gov-muted lg:hidden">{row.parcel.barangay}, {row.areaHa.toFixed(2)} ha</span><span className="block lg:hidden">Recommended: <strong>{given(row)}</strong></span><span className="block text-gov-muted lg:hidden">Before: {before(row)}</span>
              {row.hold && <strong className="mt-1 block text-amber-900">{row.hold}</strong>}<span className="mt-1 block">{why(row)}</span>{row.needsVerification && row.status !== 'Received' && <span className="mt-1 block text-amber-900">Registration still needs MAO verification.</span>}</td>
            <td className="hidden p-3 lg:table-cell">{row.parcel.barangay}</td><td className="hidden whitespace-nowrap p-3 tabular-nums lg:table-cell">{row.areaHa.toFixed(2)} ha<span className="block text-gov-muted">{row.parcels.length} {row.parcels.length === 1 ? 'lot' : 'lots'}</span></td>
            <td className="hidden p-3 lg:table-cell">{before(row)}</td><td className="hidden p-3 font-bold lg:table-cell">{given(row)}</td>
            <td className="hidden p-3 lg:table-cell"><span className={`inline-block whitespace-nowrap rounded px-2 py-1 font-semibold ${tone[row.status]}`}>{statusName(row.status)}</span></td>
            <td className="p-3"><div className="flex flex-col gap-2">{canGive && row.status !== 'Received' && !row.stop && <button type="button" className={`gov-btn whitespace-nowrap ${row.status === 'Suggested' ? 'gov-btn-primary' : 'gov-btn-secondary'}`} onClick={() => onRelease(program.id, row.parcel.tagNumber)}>{row.status === 'Check first' ? 'Check and give' : 'Give now'}</button>}
              {row.status !== 'Received' && <button type="button" aria-label={`Change the place of ${row.parcel.raiserName}`} className="gov-btn gov-btn-secondary whitespace-nowrap" onClick={() => startChange(row)}>{row.stop ? 'Settle this' : 'Change'}</button>}</div></td>
          </tr>)}</tbody></table></div>}
      </OfficePanel></>}
    {open && program.category !== 'Cash / Voucher' && <ListApproval program={program.id} rows={rows.filter((row) => row.status === 'Suggested')} required={rules.needApproval} />}
    {editing && <Dialog title="Rules of this program" subtitle={program.title} onClose={() => setEditing(false)}><AidRulesForm rules={rules} onClose={() => setEditing(false)} onSave={(next) => { onRules(next); setEditing(false); }} /></Dialog>}
    {changing && <Dialog title={changing.parcel.raiserName} subtitle={program.title} onClose={() => setChanging(null)}><form onSubmit={saveChange} className="space-y-4 text-sm">
      <p>Now: <strong>{changing.level}</strong>, {statusName(changing.status).toLowerCase()}, {changing.score} points.{changing.hold && ' ' + changing.hold}</p>
      {!ready ? <p role="alert" className="rounded-md bg-amber-50 p-3 text-amber-950">Manual changes are not turned on yet. Run the newest SUPABASE_UPDATE.sql once in the Supabase SQL Editor, then open this page again.</p> : <>
        <fieldset><legend className="font-semibold">What should change?</legend><div className="mt-2 grid gap-2 sm:grid-cols-2">{ACTIONS.map(([value, name, text]) => <label key={value} className={`flex cursor-pointer items-start gap-3 rounded-md border p-3 ${action === value ? 'border-gov-green bg-gov-green-soft' : 'border-gov-line'}`}>
          <input type="radio" name="action" className="mt-1" checked={action === value} onChange={() => setAction(value)} /><span><strong className="block">{name}</strong>{text}</span></label>)}</div></fieldset>
        <label className="block font-semibold">Reason<textarea name="reason" required minLength={10} maxLength={500} rows={3} className={`${OFFICE_INPUT_CLASS} mt-1 !text-sm`} /><span className="mt-1 block font-normal text-gov-muted">Your name, the date and this reason are saved. They cannot be edited later and appear on the printed list.</span></label></>}
      {problem && <p role="alert" className="text-red-800">{problem}</p>}
      <div className="flex justify-end gap-2"><button type="button" className="gov-btn gov-btn-secondary" onClick={() => setChanging(null)}>Cancel</button><button className="gov-btn gov-btn-primary" disabled={busy || !ready}>{busy ? 'Saving…' : 'Save change'}</button></div></form></Dialog>}
  </div>;
}

/** Past assistance for one farmer. Older manual records are visible to the Central Admin only. */
export function AidHistory({ parcel }: { parcel: FarmParcel }) {
  const { parcels, subsidyHistory, subsidyClaims, subsidyPrograms, currentUser } = useApp();
  const [releases, setReleases] = useState<DistributionEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    loadDistribution(true).then((entries) => { if (active) setReleases(entries); }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, []);
  const isAdmin = currentUser?.role === 'Central Admin';
  const entries = farmerAid(parcel, parcels, { releases: releases || [], history: isAdmin ? subsidyHistory : [], claims: isAdmin ? subsidyClaims : [] });
  return <section className="border-t border-gov-line px-4 py-4 text-sm sm:px-5" aria-label="Assistance received">
    <h4 className="font-semibold">Seedlings and fertilizer received</h4>
    {failed ? <p role="alert" className="mt-1 text-red-800">The release ledger could not be loaded. Check the connection before releasing anything.</p> :
      !releases ? <p role="status" className="mt-1">Loading past assistance…</p> :
      !entries.length ? <p className="mt-1 text-gov-muted">No assistance is recorded for this farmer{isAdmin ? '' : ' in the release ledger'}.</p> :
      <ul className="mt-2 divide-y divide-gov-line">{entries.map((entry) => <li key={entry.id} className="flex flex-wrap justify-between gap-x-4 py-2">
        <span><strong>{entry.item}</strong>{entry.quantity && `, ${entry.quantity}`}
          <span className="block text-gov-muted">{subsidyPrograms.find((program) => program.id === entry.programId)?.title || entry.category}</span></span>
        <span className="text-right">{dayText(entry.date) || 'No date'}{entry.receipt && <span className="block text-gov-muted">Receipt {entry.receipt}</span>}</span>
      </li>)}</ul>}
    {!isAdmin && releases && <p className="mt-2 text-gov-muted">Older manual records are kept by the MAO. Ask the Central Admin if you need them checked.</p>}
  </section>;
}
