import { programKind } from '../data/assistance';
import { useMemo, useState } from 'react';
import { matchesWords, releaseDate, dayText } from '../data/aidPriority';
import type { AidSources } from '../data/aidPriority';
import { distributionBoard } from '../data/distributionBoard';
import type { PriorityChange } from '../data/aidRules';
import { aidRules } from '../data/aidRules';
import { useListApproval } from '../utils/fieldService';
import { ScanCard } from './FarmerCard';
import { ActionMenu } from './RecordMenus';
import { FileSignature, Printer } from 'lucide-react';
import { farmerKey } from '../data/officeRegistry';
import { amountText } from './DistributionSummary';
import type { FarmParcel, GovernmentSubsidyProgram } from '../types';
import { printOfficeDocument } from '../utils/officeDistribution';
import type { StockItem } from '../utils/officeDistribution';

const field = 'mt-1 block w-full rounded border border-gov-line-strong bg-white px-3 py-2.5 text-base text-gov-ink outline-none focus:border-gov-green focus:ring-1 focus:ring-gov-green';
const PAGE = 8;

/** One page for a program: who is next, who already received, and how each barangay is doing. */
export function DistributionBoard({ programs, program, onProgram, parcels, stock, sources, changes, isAdmin, onGive, onReceipt, onHistory }: {
  programs: GovernmentSubsidyProgram[];
  program: GovernmentSubsidyProgram;
  onProgram: (id: string) => void;
  parcels: FarmParcel[];
  stock: StockItem[];
  sources: AidSources;
  changes: PriorityChange[];
  isAdmin: boolean;
  onGive: (farmer: string, parcel: string) => void;
  onReceipt: (id: string) => void;
  onHistory: (parcel: FarmParcel) => void;
}) {
  const [search, setSearch] = useState('');
  const [shown, setShown] = useState([PAGE, PAGE]);
  const [view, setView] = useState<'next' | 'today' | 'received'>('next');
  const [error, setError] = useState('');
  const [barangay, setBarangay] = useState('');
  const board = useMemo(() => distributionBoard({ program, parcels, stock, changes, ...sources }), [program, parcels, stock, changes, sources.releases, sources.history, sources.claims]);
  // Field officers see only their own barangays and the signed ledger, so their list is by name, not by rank.
  const queue = useMemo(() => isAdmin ? board.next : [...board.next].sort((a, b) => a.parcel.raiserName.localeCompare(b.parcel.raiserName)), [board, isAdmin]);
  const next = queue.map((row, index) => ({ ...row, place: index + 1 })).filter((row) => (!barangay || row.parcel.barangay === barangay) && matchesWords(`${row.parcel.raiserName} ${row.parcel.barangay} ${row.parcel.swineNameOrId}`, search));
  const received = board.received.filter((row) => (!barangay || row.barangay === barangay) && matchesWords(`${row.name} ${row.barangay} ${row.items.map((item) => item.receipt).join(' ')}`, search));
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
  // The same list, only the releases saved today, for the end of a release day.
  const isToday = (row: typeof received[number]) => row.items.some((item) => item.date === today);
  const listed = !search.trim() && view === 'today' ? received.filter(isToday) : received;
  const required = aidRules(program.rules).needApproval, approval = useListApproval(required ? program.id : '');
  const signed = new Set(approval.approval?.decision === 'Approved' ? approval.approval.farmers.map((line) => line.key) : []);
  const blocked = (key: string) => required && !signed.has(key);
  const kinds = stock.filter((item) => program.category === 'Farm Input Pack' || programKind(item.category) === program.category);
  const percent = board.farmers ? Math.round(board.served / board.farmers * 100) : 0;
  const waiting = board.next.filter((row) => row.status === 'Waiting' || row.status === 'Suggested').length;
  const checks = board.next.filter((row) => row.level === 'For verification').length;

  const print = () => {
    try {
      printOfficeDocument({ title: 'Seed and Fertilizer Distribution List', sections: [
        { title: `${program.title}, ${program.season}. ${board.served} of ${board.farmers} farmers received`, rows: [['Barangay', 'Farmers', 'Received', 'Not yet'], ...board.barangays.map((row) => [row.name, row.farmers, row.received, row.farmers - row.received])] },
        { title: 'Already received', rows: [['No.', 'Farmer', 'Barangay', 'What was given', 'Date', 'Receipt'], ...board.received.map((row, index) => [index + 1, row.name, row.barangay, row.items.map((item) => item.text).join('; '), row.items[0].date, row.items.map((item) => item.receipt).filter(Boolean).join('; ')])] },
        { title: isAdmin ? 'Not yet received, in order of need' : 'Not yet received', rows: [['No.', 'Farmer', 'Barangay', 'Basis'], ...queue.map((row, index) => [index + 1, row.parcel.raiserName, row.parcel.barangay, isAdmin ? row.hold || row.reasons.join('; ') : ''])] }
      ], signatories: ['Prepared by', 'Verified by', 'Approved by the Municipal Agriculturist'] });
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'The list could not be printed.'); }
  };
  const givenToday = board.received.filter(isToday).length;
  const printToday = () => {
    const rows = board.received.filter((row) => (!barangay || row.barangay === barangay) && isToday(row)).flatMap((row) => row.items.filter((item) => item.date === today).map((item) => [row.name, row.barangay, item.text, item.receipt || 'Not written']));
    try {
      printOfficeDocument({ title: 'Releases Today', sections: [{ title: `${program.title}, ${program.season}. ${releaseDate(new Date().toISOString())}. ${rows.length} ${rows.length === 1 ? 'release' : 'releases'}${barangay ? ' in ' + barangay : ''}`, rows: [['No.', 'Farmer', 'Barangay', 'What was given', 'Receipt'], ...rows.map((row, index) => [index + 1, ...row])] }], signatories: ['Released by', 'Checked against the signed receipts by', 'Noted by the Municipal Agriculturist'] });
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'The list could not be printed.'); }
  };
  const amount = (row: typeof queue[number]) => row.amount === null ? program.defaultQuantity : amountText(row.amount, board.unit || 'units');
  // Only farmers with nothing left to check, and for the admin only as many as the stock can serve.
  const signers = queue.map((row, index) => ({ ...row, place: index + 1 })).filter((row) => !row.hold && !blocked(row.key) && (!barangay || row.parcel.barangay === barangay) && (!isAdmin || board.reach === null || row.place <= board.reach));
  const signingSheet = () => {
    try {
      printOfficeDocument({ title: 'Release Day Signing Sheet', landscape: true, sections: [{ title: [program.title, program.season, barangay || 'All barangays', program.distributionDate && 'Release day ' + dayText(program.distributionDate), program.venue].filter(Boolean).join(', '),
        rows: [['No.', 'Farmer', 'Barangay', 'Area (ha)', 'Amount', 'Receipt number', 'Date received', 'Signature'], ...signers.map((row, index) => [index + 1, row.parcel.raiserName, row.parcel.barangay, row.areaHa.toFixed(2), amount(row), '', '', ''])] }],
        signatories: ['Released by', 'Witnessed by', 'Approved by the Municipal Agriculturist'] });
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'The sheet could not be printed.'); }
  };
  // A search looks in both lists, so the answer to “did this farmer receive?” is always on screen.
  const searching = !!search.trim();
  const more = (side: 0 | 1, total: number) => total > shown[side] && <button type="button" className="gov-btn gov-btn-secondary m-4" onClick={() => setShown((value) => value.map((count, index) => index === side ? count + 25 : count))}>Show more ({total - shown[side]} left)</button>;

  return <div className="space-y-6">
    {required && approval.loaded && approval.approval?.decision !== 'Approved' && <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"><strong className="block">{approval.approval ? 'The list was returned for correction.' : approval.failed ? 'The approved list could not be read.' : 'The MAO has not approved the list yet.'}</strong>{approval.failed || approval.approval?.note || (isAdmin ? 'Open Programs, click Prioritize and approve the list there.' : 'Wait for the approval before giving anything from this program.')}</p>}
    <section aria-label="Distribution progress" className="rounded-lg border border-gov-line bg-white p-4 sm:p-5">
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div className="space-y-4">
          <label className="block text-sm font-semibold">What are you giving?<select value={program.id} onChange={(event) => { onProgram(event.target.value); setShown([PAGE, PAGE]); }} className={field}>{programs.map((item) => <option key={item.id} value={item.id}>{item.title}, {item.season}</option>)}</select></label>
          {(program.distributionDate || program.venue) && <p className="text-sm leading-relaxed"><strong>Release day:</strong> {[dayText(program.distributionDate), program.venue].filter(Boolean).join(', ')}</p>}
          <p className="text-sm leading-relaxed"><strong>In stock:</strong> {kinds.filter((item) => item.quantity > 0).map((item) => `${item.item}, ${item.quantity} ${item.unit}${item.quantity !== 1 && (item.unit === 'bag' || item.unit === 'pack') ? 's' : ''}`).join('; ') || 'nothing left'}.
            {isAdmin && board.reach !== null && waiting > 0 && (board.reach >= waiting ? ' Enough for every farmer still waiting.' : board.reach ? ` Enough for the next ${board.reach} ${board.reach === 1 ? 'farmer' : 'farmers'}.` : ' Not enough for the next farmer.')}</p>
        </div>
        <div><p><strong className="text-4xl font-extrabold tabular-nums">{board.served}</strong> <span className="text-lg">of {board.farmers} farmers{isAdmin ? '' : ' in your barangays'} have received</span></p>
          {checks > 0 && <p className="mt-1 text-sm text-amber-900">{checks} more {checks === 1 ? 'needs' : 'need'} checking first.</p>}
          <div role="progressbar" aria-label="Farmers who have received" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} className="mt-3 h-3 overflow-hidden rounded bg-slate-200"><div className="h-full bg-gov-green" style={{ width: `${percent}%` }} /></div>
          <p className="mt-2 text-sm">{givenToday ? `${givenToday} ${givenToday === 1 ? 'farmer' : 'farmers'} received today.` : 'No one has received today.'}</p></div>
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-red-800">{error}</p>}
    </section>

    <section aria-label="Farmers" className="rounded-lg border border-gov-line bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-end gap-3"><label className="block min-w-60 flex-[2] text-sm font-semibold">Find a farmer<input type="search" placeholder="Type a name or receipt number" value={search} onChange={(event) => setSearch(event.target.value)} className={field} /></label>
        <label className="block min-w-40 flex-1 text-sm font-semibold">Barangay<select value={barangay} onChange={(event) => { setBarangay(event.target.value); setShown([PAGE, PAGE]); }} className={field}><option value="">All barangays</option>{board.barangays.map((row) => <option key={row.name}>{row.name}</option>)}</select></label>
        <ScanCard parcels={parcels} onFound={(parcel) => onGive(farmerKey(parcel), parcel.tagNumber)} />
        <ActionMenu label="Print lists" className="gov-btn gov-btn-secondary min-h-11" groups={[{ items: [...(signers.length ? [{ label: `Signing sheet (${signers.length})`, icon: FileSignature, onSelect: signingSheet }] : []), ...(givenToday ? [{ label: `Releases today (${givenToday})`, icon: Printer, onSelect: printToday }] : []), { label: 'Full list', icon: Printer, onSelect: print }] }]}>Print lists</ActionMenu></div>
      {!searching ? <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Choose the list">{([['next', 'Not yet received', board.next.length], ['today', 'Received today', givenToday], ['received', 'Already received', board.received.length]] as const).map(([value, name, count]) =>
        <button key={value} type="button" aria-pressed={view === value} className={`gov-btn min-h-11 ${view === value ? 'gov-btn-primary' : 'gov-btn-secondary'}`} onClick={() => setView(value)}>{name} ({count})</button>)}</div> :
        !next.length && !received.length && <p role="status" className="mt-4 text-sm">No farmer in this program matches. Check the spelling, or register the farmer first.</p>}
    </section>

    <div className="space-y-6">
      {(searching ? next.length > 0 : view === 'next') && <section aria-labelledby="next-title" className="overflow-hidden rounded-lg border border-gov-line bg-white">
        <div className="border-b border-gov-line p-4"><h2 id="next-title" className="text-lg font-bold">Not yet received ({board.next.length})</h2>
          <p className="text-sm text-gov-muted">{isAdmin ? 'In order of need, with a fair share for each barangay.' : 'Follow the list approved by the MAO.'}</p></div>
        {!next.length ? <p className="p-4 text-sm">{board.next.length ? 'No one in this barangay is waiting.' : 'Everyone in this program has received.'}</p> :
          <ol className="divide-y divide-gov-line">{next.slice(0, shown[0]).map((row) => <li key={row.key} className="flex items-start gap-3 p-4 text-sm">
            {isAdmin && <span className="w-8 shrink-0 text-lg font-bold tabular-nums text-gov-gold">{row.place}</span>}
            <div className="min-w-0 flex-1"><button type="button" title="See what this farmer received" className="cursor-pointer text-left text-base font-bold text-gov-green underline" onClick={() => onHistory(row.parcel)}>{row.parcel.raiserName}</button><span className="block text-gov-muted">{row.parcel.barangay}, {row.areaHa.toFixed(2)} ha{!row.stop && `, gets ${amount(row)}`}</span>
              {blocked(row.key) ? <span className="mt-1 block font-semibold text-amber-900">Not on the approved list</span> : row.hold ? <span className="mt-1 block font-semibold text-amber-900">Check first: {row.hold}</span> : isAdmin && <span className="mt-1 block">{row.reasons[0]}</span>}
              {isAdmin && board.reach !== null && row.status === 'Suggested' && row.place === board.reach && board.reach < waiting && <strong className="mt-1 block text-red-800">The stock runs out after this farmer.</strong>}</div>
            {!blocked(row.key) && <button type="button" className={`gov-btn shrink-0 ${row.hold ? 'gov-btn-secondary' : 'gov-btn-primary'}`} onClick={() => onGive(row.key, row.parcel.tagNumber)}>{row.hold ? 'Check' : 'Give'}</button>}</li>)}</ol>}
        {more(0, next.length)}
      </section>}
      {(searching ? received.length > 0 : view !== 'next') && <section aria-labelledby="received-title" className="overflow-hidden rounded-lg border border-gov-line bg-white">
        <div className="border-b border-gov-line p-4"><h2 id="received-title" className="text-lg font-bold">{!searching && view === 'today' ? `Received today (${givenToday})` : `Already received (${board.received.length})`}</h2><p className="text-sm text-gov-muted">These farmers cannot receive again from this program.</p></div>
        {!listed.length ? <p className="p-4 text-sm">{view === 'today' ? 'No one has received today.' : board.received.length ? 'No one in this barangay has received yet.' : 'No one yet. The first farmer you give to will appear here.'}</p> :
          <ul className="divide-y divide-gov-line">{listed.slice(0, shown[1]).map((row) => <li key={row.key} className="flex items-start justify-between gap-3 p-4 text-sm">
            <div className="min-w-0">{row.parcel ? <button type="button" title="See what this farmer received" className="cursor-pointer text-left text-base font-bold text-gov-green underline" onClick={() => onHistory(row.parcel!)}>{row.name}</button> : <strong className="text-base">{row.name}</strong>}<span className="block text-gov-muted">{row.barangay}{!row.parcel && ', no longer in the active list'}</span>
              {row.items.map((item) => <span key={item.id} className="mt-1 block">{item.text}, {dayText(item.date) || 'no date'}{item.receipt && `, receipt ${item.receipt}`}{item.ledger && <> <button type="button" className="cursor-pointer font-semibold text-gov-green underline" onClick={() => onReceipt(item.id)}>Print receipt</button></>}</span>)}{row.short > 0 && <span className="mt-1 block text-amber-900">{amountText(row.short, board.unit)} less than the amount in the program.</span>}</div>
            {row.partial && row.parcel && <button type="button" className="gov-btn gov-btn-secondary shrink-0" onClick={() => onGive(row.key, row.parcel!.tagNumber)}>Give the other item</button>}</li>)}</ul>}
        {more(1, listed.length)}
      </section>}
    </div>

    <details className="rounded-lg border border-gov-line bg-white p-4 sm:p-5">
      <summary className="cursor-pointer font-semibold text-gov-green">Is every barangay getting its share?</summary>
      <ul className="mt-3 grid gap-x-10 sm:grid-cols-2">{board.barangays.map((row) => { const share = Math.round(row.received / row.farmers * 100); return <li key={row.name} className="border-b border-gov-line py-3 text-sm">
        <div className="flex justify-between gap-3"><strong>{row.name}</strong><span className="tabular-nums">{row.received} of {row.farmers} farmers, {share}%</span></div>
        <div aria-hidden="true" className="mt-2 h-2 overflow-hidden rounded bg-slate-200"><div className="h-full bg-gov-green" style={{ width: `${share}%` }} /></div></li>; })}</ul>
    </details>
  </div>;
}
