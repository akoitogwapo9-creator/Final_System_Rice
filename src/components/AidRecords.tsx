import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { aidByFarmer } from '../data/aidFarmers';
import type { AidFarmer, AidLine } from '../data/aidFarmers';
import { farmerAid, matchesWords, releaseDate, dayText } from '../data/aidPriority';
import { farmerKey } from '../data/officeRegistry';
import { otherRegistrations } from '../data/samePerson';
import type { FarmParcel } from '../types';
import { cancelDistribution, loadCancelled, loadDistribution } from '../utils/officeDistribution';
import type { CancelledEntry, DistributionEntry } from '../utils/officeDistribution';

const field = 'mt-1 block w-full rounded border border-gov-line-strong bg-white px-3 py-2.5 text-sm text-gov-ink';
const PAGE = 50;

/** Delete with a second step. Signed records also need a reason, which is kept with the copy. */
export function DeleteRecord({ about, signed, onDelete, reverse }: { about: string; signed: boolean; onDelete: (why: string, returned: boolean) => Promise<void> | void; /** A release stays in the history, marked as reversed. */ reverse?: boolean }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!asking) return <button type="button" className="gov-btn gov-btn-danger" aria-label={`${reverse ? 'Reverse' : 'Delete'} ${about}`} onClick={() => setAsking(true)}>{reverse ? 'Reverse' : 'Delete'}</button>;
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget), why = String(form.get('why') || '').trim();
    setBusy(true); setError('');
    try { await onDelete(why, !reverse || form.has('returned')); setAsking(false); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'The record was not deleted.'); }
    finally { setBusy(false); }
  };
  return <form onSubmit={submit} className="w-full min-w-56 max-w-sm space-y-2 rounded-md bg-red-50 p-3 text-left text-sm text-red-950">
    <p className="font-semibold">{reverse ? 'Reverse' : 'Delete'} {about}?</p>
    {signed && <><p>{reverse ? 'The record stays, marked as reversed, and the farmer can receive this amount again.' : 'The stock is corrected, and a copy stays in Deleted records.'}</p>{reverse && <label className="flex gap-2 font-semibold"><input name="returned" type="checkbox" /> The item was brought back to the office</label>}
      <label className="block font-semibold">Why is it wrong?<input name="why" required minLength={5} maxLength={300} autoFocus className={field} /></label></>}
    {error && <p role="alert" className="font-semibold">{error}</p>}
    <div className="flex flex-wrap gap-2"><button className="gov-btn gov-btn-danger" disabled={busy}>{busy ? 'Saving…' : reverse ? 'Yes, reverse' : 'Yes, delete'}</button>
      <button type="button" className="gov-btn gov-btn-secondary" disabled={busy} onClick={() => { setAsking(false); setError(''); }}>Keep it</button></div>
  </form>;
}

/** Everything one farmer received, opened from any assistance page. */
export function FarmerAidDialog({ parcel, onClose, onGive, onAdd, onChanged }: {
  parcel: FarmParcel | null; onClose: () => void; onGive?: (parcel: FarmParcel) => void; onAdd?: (parcel: FarmParcel) => void; onChanged?: () => void;
}) {
  const { parcels, subsidyHistory, subsidyClaims, subsidyPrograms, currentUser, deleteSubsidyHistoryEntry } = useApp();
  const isAdmin = currentUser?.role === 'Central Admin';
  const box = useRef<HTMLDialogElement>(null);
  const [releases, setReleases] = useState<DistributionEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => loadDistribution(true).then((entries) => { setReleases(entries); setFailed(false); }).catch(() => setFailed(true)), []);
  useEffect(() => { if (parcel) { if (!box.current?.open) box.current?.showModal(); void load(); } }, [parcel, load]);
  const twins = useMemo(() => parcel ? otherRegistrations(parcels.filter((item) => !item.isArchived)).get(farmerKey(parcel)) || [] : [], [parcel, parcels]);
  if (!parcel) return null;
  const sources = { releases: releases || [], history: isAdmin ? subsidyHistory : [], claims: isAdmin ? subsidyClaims : [] };
  const signed = new Map((releases || []).map((entry) => [entry.id, entry]));
  const rows = [parcel, ...twins].flatMap((person) => farmerAid(person, parcels, sources).map((entry) => ({ ...entry, person }))).sort((a, b) => b.date.localeCompare(a.date));
  const lots = parcels.filter((item) => !item.isArchived && farmerKey(item) === farmerKey(parcel));
  const remove = async (id: string, why: string) => {
    if (signed.has(id)) await cancelDistribution(id, why);
    else deleteSubsidyHistoryEntry(subsidyHistory.some((entry) => entry.id === id) ? id : 'hist::' + id);
    await load();
    onChanged?.();
  };
  const leave = (then: (parcel: FarmParcel) => void) => { box.current?.close(); then(parcel); };
  return <dialog ref={box} aria-labelledby="farmer-aid-title" onClose={onClose} onClick={(event) => { if (event.target === box.current) box.current?.close(); }}
    className="m-auto max-h-[92vh] w-[min(56rem,94vw)] overflow-y-auto rounded-xl bg-white p-0 text-gov-ink shadow-xl backdrop:bg-black/50">
    <div className="space-y-4 p-4 sm:p-6">
      <div className="flex items-start justify-between gap-4"><div><h2 id="farmer-aid-title" className="text-xl font-bold">{parcel.raiserName}</h2>
        <p className="text-sm text-gov-muted">{parcel.barangay}, {lots.length} {lots.length === 1 ? 'lot' : 'lots'}, {lots.reduce((sum, item) => sum + Number(item.areaHa || item.weightKg || 0), 0).toFixed(2)} ha</p></div>
        <button type="button" aria-label="Close" className="cursor-pointer rounded-md border border-gov-line p-2 hover:bg-gov-canvas" onClick={() => box.current?.close()}><X className="h-5 w-5" /></button></div>
      {twins.length > 0 && <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-950"><strong>This person may be registered twice.</strong> Also listed as {twins.map((item) => `${item.raiserName}, ${item.barangay}`).join('; ')}. Both records are shown here.</p>}
      {failed ? <p role="alert" className="text-sm text-red-800">The signed releases could not be loaded. Check the connection before giving anything.</p> :
        !releases ? <p role="status" className="text-sm">Loading what was received…</p> :
        <section aria-label="Received"><h3 className="font-bold">{rows.length ? `Received ${rows.length} ${rows.length === 1 ? 'time' : 'times'}` : 'Has not received anything yet'}</h3>
          {rows.length > 0 && <div className="mt-2 overflow-x-auto"><table className="stack-table w-full min-w-[520px] text-left text-sm">
            <thead className="bg-slate-100"><tr>{['Date', 'What was given', 'Receipt', ...(isAdmin ? [''] : [])].map((name) => <th key={name} scope="col" className="p-3">{name || <span className="sr-only">Action</span>}</th>)}</tr></thead>
            <tbody>{rows.map((entry) => { const release = signed.get(entry.id); return <tr key={entry.id} className="border-b border-gov-line align-top">
              <td className="whitespace-nowrap p-3 tabular-nums">{dayText(entry.date) || 'No date'}</td>
              <td className="p-3"><strong>{entry.item}</strong>{entry.quantity && `, ${entry.quantity}`}<span className="block text-gov-muted">{subsidyPrograms.find((program) => program.id === entry.programId)?.title || entry.category}</span>
                {entry.person !== parcel && <span className="block text-amber-900">Under the record in {entry.person.barangay}</span>}</td>
              <td className="p-3">{entry.receipt || 'None recorded'}{release?.recipient && release.recipient !== parcel.raiserName && <span className="block text-gov-muted">Received by {release.recipient}</span>}{release?.recorded_by && <span className="block text-gov-muted">Recorded by {release.recorded_by}</span>}</td>
              {isAdmin && <td className="p-3 text-right"><DeleteRecord about={`${entry.item}, ${dayText(entry.date) || 'no date'}`} signed={signed.has(entry.id)} onDelete={(why) => remove(entry.id, why)} /></td>}
            </tr>; })}</tbody></table></div>}
          {!isAdmin && <p className="mt-2 text-sm text-gov-muted">Older manual records are kept by the MAO.</p>}</section>}
      {!parcel.isArchived && (onGive || onAdd) && <div className="flex flex-wrap gap-2">
        {onGive && <button type="button" className="gov-btn gov-btn-primary" onClick={() => leave(onGive)}>Give seed or fertilizer</button>}
        {onAdd && <button type="button" className="gov-btn gov-btn-secondary" onClick={() => leave(onAdd)}>Add past release</button>}</div>}
    </div>
  </dialog>;
}

const Got = ({ line }: { line?: AidLine }) => line ? <><strong>{dayText(line.dateGiven) || 'No date'}</strong><span className="block text-gov-muted">{line.itemGiven}, {line.quantityGiven}</span></> : <span className="text-gov-muted">Not yet</span>;

/** Every farmer in one table. A click opens what that farmer received. */
export function AidFarmersTable({ parcels, lines, onOpen }: { parcels: FarmParcel[]; lines: AidLine[]; onOpen: (parcel: FarmParcel) => void }) {
  const [query, setQuery] = useState('');
  const [barangay, setBarangay] = useState('');
  const [view, setView] = useState<'all' | 'yes' | 'no'>('all');
  const [shown, setShown] = useState(PAGE);
  const rows = useMemo(() => aidByFarmer(parcels, lines), [parcels, lines]);
  const places = useMemo(() => [...new Set(rows.map((row) => row.barangay))].filter(Boolean).sort(), [rows]);
  const found = rows.filter((row) => (!barangay || row.barangay === barangay) && matchesWords(`${row.name} ${row.barangay} ${row.parcel?.swineNameOrId || ''}`, query));
  const views: [typeof view, string, AidFarmer[]][] = [['all', 'Everyone', found], ['yes', 'Has received', found.filter((row) => row.count)], ['no', 'Never received', found.filter((row) => !row.count)]];
  const visible = views.find(([value]) => value === view)![2];
  return <section aria-label="All farmers" className="overflow-hidden rounded-lg border border-gov-line bg-white">
    <div className="space-y-3 border-b border-gov-line p-4">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter farmers">{views.map(([value, name, list]) => <button key={value} type="button" aria-pressed={view === value} onClick={() => { setView(value); setShown(PAGE); }} className={`gov-btn ${view === value ? 'gov-btn-primary' : 'gov-btn-secondary'}`}>{name} {list.length}</button>)}</div>
      <div className="grid max-w-2xl gap-3 sm:grid-cols-2"><label className="block text-sm font-semibold">Find a farmer<input type="search" value={query} onChange={(event) => { setQuery(event.target.value); setShown(PAGE); }} className={field} /></label>
        <label className="block text-sm font-semibold">Barangay<select value={barangay} onChange={(event) => { setBarangay(event.target.value); setShown(PAGE); }} className={field}><option value="">All barangays</option>{places.map((name) => <option key={name}>{name}</option>)}</select></label></div>
    </div>
    {!visible.length ? <p className="p-4 text-sm">No farmer matches. Clear the search or choose Everyone.</p> : <div className="overflow-x-auto"><table className="stack-table w-full min-w-[680px] text-left text-sm">
      <thead className="bg-slate-100"><tr>{['Farmer', 'Seed', 'Fertilizer', 'Pesticide', 'Input pack or cash', 'Times'].map((name) => <th key={name} scope="col" className="p-3">{name}</th>)}</tr></thead>
      <tbody>{visible.slice(0, shown).map((row) => <tr key={row.key} onClick={() => row.parcel && onOpen(row.parcel)} className={`border-t border-gov-line align-top ${row.parcel ? 'cursor-pointer hover:bg-gov-green-soft' : ''}`}>
        <td className="p-3">{row.parcel ? <button type="button" className="cursor-pointer text-left font-bold text-gov-green underline">{row.name}</button> : <strong>{row.name}</strong>}<span className="block text-gov-muted">{row.barangay}{!row.listed && ', no longer in the active list'}</span></td>
        <td data-label="Seed" className="p-3"><Got line={row.seed} /></td><td data-label="Fertilizer" className="p-3"><Got line={row.fertilizer} /></td><td data-label="Pesticide" className="p-3">{row.pesticide ? <Got line={row.pesticide} /> : <span className="text-gov-muted">None</span>}</td><td data-label="Input pack or cash" className="p-3">{row.other ? <Got line={row.other} /> : <span className="text-gov-muted">None</span>}</td>
        <td data-label="Times" className="p-3 font-bold md:text-lg tabular-nums">{row.count}</td></tr>)}</tbody></table></div>}
    {visible.length > shown && <button type="button" className="gov-btn gov-btn-secondary m-4" onClick={() => setShown(shown + PAGE)}>Show more ({visible.length - shown} left)</button>}
  </section>;
}

/** Copies of deleted signed records, so nothing disappears without a trace. */
export function DeletedRecords({ version }: { version: number }) {
  const [rows, setRows] = useState<CancelledEntry[]>([]);
  useEffect(() => { let active = true; void loadCancelled().then((list) => { if (active) setRows(list); }).catch(() => {}); return () => { active = false; }; }, [version]);
  if (!rows.length) return null;
  return <details className="rounded-lg border border-gov-line bg-white text-sm"><summary className="cursor-pointer px-4 py-3 font-semibold text-gov-green">Deleted records ({rows.length})</summary>
    <div className="overflow-x-auto border-t border-gov-line"><table className="stack-table w-full min-w-[640px] text-left"><thead className="bg-slate-100"><tr>{['Deleted on', 'Record', 'Why', 'Deleted by'].map((name) => <th key={name} scope="col" className="p-3">{name}</th>)}</tr></thead>
      <tbody>{rows.map(({ id, entry, reason, cancelled_at, cancelled_by }) => <tr key={id} className="border-t border-gov-line align-top"><td data-label="Deleted on" className="whitespace-nowrap p-3">{dayText(releaseDate(cancelled_at))}</td>
        <td className="p-3"><strong>{entry.entry_type === 'Restock' ? 'Delivery' : entry.farmer_name}</strong><span className="block text-gov-muted">{entry.entry_type === 'Request' && 'Request, '}{entry.item}, {entry.quantity} {entry.unit}, {dayText(releaseDate(entry.recorded_at))}{entry.acknowledgment && `, receipt ${entry.acknowledgment}`}</span></td>
        <td data-label="Why" className="p-3">{reason}</td><td data-label="Deleted by" className="p-3">{cancelled_by}</td></tr>)}</tbody></table></div></details>;
}
