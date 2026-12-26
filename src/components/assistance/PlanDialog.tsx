import { useEffect, useMemo, useState } from 'react';
import type { AidCandidate, AidItem } from '../../data/assistance';
import { amountText, rateText } from '../../data/assistance';
import { matchesWords } from '../../data/aidPriority';
import { aidCall, loadCandidates } from '../../utils/assistance';
import { OfficeDialog } from '../OfficeDialog';
import { aidField, aidLabel } from './parts';

type Change = { quantity: string; reason: string };
type Planned = { parcel_id: string; recommended: number; approved: number; why: string };

/** Who receives an item and how much. The database computes every amount; the office may leave someone out or lower an amount, with a reason. */
export function PlanDialog({ item, draft, onClose, onApproved }: { item: AidItem; draft: boolean; onClose: () => void; onApproved: (text: string) => void }) {
  const [rows, setRows] = useState<AidCandidate[] | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), [show, setShow] = useState<'yes' | 'no'>('yes'), [query, setQuery] = useState('');
  const [out, setOut] = useState<Set<string>>(new Set()), [changes, setChanges] = useState<Record<string, Change>>({}), [note, setNote] = useState(''), [share, setShare] = useState(false), [shared, setShared] = useState<Map<string, Planned> | null>(null);
  useEffect(() => { let active = true; loadCandidates(item.id).then((found) => active && setRows(found), (reason) => active && setError(reason.message)); return () => { active = false; }; }, [item.id]);
  const fit = useMemo(() => (rows || []).filter((row) => !row.problem), [rows]), not = (rows || []).filter((row) => row.problem), fresh = useMemo(() => fit.filter((row) => !row.listed), [fit]), chosen = useMemo(() => fresh.filter((row) => !out.has(row.parcel_id)), [fresh, out]);
  const full = (row: AidCandidate) => Number(row.amount || 0), wanted = (row: AidCandidate) => changes[row.parcel_id] ? Number(changes[row.parcel_id].quantity || 0) : full(row);
  const need = chosen.reduce((sum, row) => sum + Math.max(0, wanted(row) - Number(row.received || 0)), 0), room = Number(item.usable) - Number(item.reserved), short = need > room;
  const wrong = chosen.filter((row) => { const change = changes[row.parcel_id]; return change && !(Number(change.quantity) > 0 && Number(change.quantity) <= full(row)); });
  const input = () => ({ item: item.id, people: out.size ? chosen.map((row) => row.parcel_id) : null, changes: Object.fromEntries(chosen.filter((row) => changes[row.parcel_id]).map((row) => [row.parcel_id, { quantity: Number(changes[row.parcel_id].quantity), reason: changes[row.parcel_id].reason.trim() }])), share });
  // The shared amounts come from the same database rule that saves them.
  useEffect(() => { if (!share || !rows || wrong.length || !chosen.length) { setShared(null); return; } let active = true; setShared(null);
    const wait = setTimeout(() => aidCall<Planned[]>('aid_plan_preview', input()).then((list) => active && setShared(new Map(list.map((row) => [row.parcel_id, row]))), (reason) => active && setError(reason.message)), 300); return () => { active = false; clearTimeout(wait); }; }, [share, rows, out, changes]);
  const change = (row: AidCandidate, part: Partial<Change> | null) => setChanges((old) => { const next = { ...old }; if (part) next[row.parcel_id] = { quantity: String(full(row)), reason: '', ...next[row.parcel_id], ...part }; else delete next[row.parcel_id]; return next; });
  const save = async () => { setBusy(true); setError(''); try { const answer = await aidCall<{ added: number; held: number; lowered: number }>('aid_approve_list', { ...input(), note: note.trim() });
    onApproved(`${answer.added} ${answer.added === 1 ? 'farmer' : 'farmers'} ${draft ? 'planned' : 'approved'} for ${item.generic}.${answer.lowered ? ` ${answer.lowered} with a lower amount.` : ''}${answer.held ? ` ${answer.held} must be checked first.` : ''}`); } catch (reason) { setError((reason as Error).message); } finally { setBusy(false); } };
  const list = (show === 'yes' ? fit : not).filter((row) => matchesWords(`${row.farmer_name} ${row.barangay}`, query));
  return <OfficeDialog title={`Farmers and amounts for ${item.generic}`} subtitle={rateText(item)} onClose={onClose}><div className="space-y-4 text-sm">{!rows ? !error && <p role="status">Computing the amounts…</p> : <>
    <p><strong>{chosen.length} {chosen.length === 1 ? 'farmer' : 'farmers'} chosen</strong>, needing {amountText(need, item.unit)}. {amountText(room, item.unit)} available now{short && <strong>, short by {amountText(Math.round((need - room) * 1000) / 1000, item.unit)}</strong>}.{fit.length - fresh.length > 0 && ` ${fit.length - fresh.length} already on the list.`}</p>
    {(short || share) && <div role="radiogroup" aria-labelledby="plan-short" className="space-y-2 rounded-lg bg-amber-50 p-3 text-amber-950"><p id="plan-short" className="font-bold">The stock is short. What should happen?</p>
      <label className="flex gap-2"><input type="radio" name="short" checked={!share} onChange={() => setShare(false)} /><span>Keep the full amounts. Farmers wait in line for the next delivery.</span></label>
      <label className="flex gap-2"><input type="radio" name="short" checked={share} onChange={() => setShare(true)} /><span>Share what is available. Everyone gets the same part of their amount.</span></label></div>}
    <div className="flex flex-wrap items-end gap-3"><div role="group" aria-label="Show" className="flex flex-wrap gap-2"><button type="button" aria-pressed={show === 'yes'} className={`gov-btn ${show === 'yes' ? 'gov-btn-primary' : 'gov-btn-secondary'}`} onClick={() => setShow('yes')}>Qualify ({fit.length})</button><button type="button" aria-pressed={show === 'no'} className={`gov-btn ${show === 'no' ? 'gov-btn-primary' : 'gov-btn-secondary'}`} onClick={() => setShow('no')}>Do not qualify ({not.length})</button></div>
      <label className={`${aidLabel} min-w-40 flex-1`}>Find a farmer<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} className={aidField} /></label></div>
    <ul aria-label={show === 'yes' ? 'Farmers who qualify' : 'Farmers who do not qualify'} className="max-h-80 divide-y divide-gov-line overflow-auto rounded border border-gov-line">{list.slice(0, 300).map((row) => { const id = row.parcel_id, edit = changes[id], final = share ? shared?.get(id)?.approved : wanted(row), on = !out.has(id);
      return <li key={row.farmer_key} className="space-y-2 p-3"><div className="flex items-start gap-3">
        {show === 'yes' && !row.listed && <input type="checkbox" className="mt-1" aria-label={`Include ${row.farmer_name}`} checked={on} onChange={() => setOut((old) => { const next = new Set(old); if (!next.delete(id)) next.add(id); return next; })} />}
        <div className="min-w-0 flex-1"><strong>{row.farmer_name}</strong><span className="block text-gov-muted">{row.barangay}</span>{row.problem ? <span className="block">{row.problem}</span> : <><span className="block">{row.calculation}</span>{row.before && <span className="block text-gov-muted">Last help: {row.before}</span>}{row.hold && !row.listed && <span className="block font-semibold text-amber-900">{row.hold}</span>}</>}</div>
        {!row.problem && <div className="shrink-0 text-right">{row.listed ? <span className="text-gov-muted">Already on the list</span> : <><span className="block text-gov-muted">Recommended {amountText(row.amount, item.unit)}</span>{on && <strong className="block text-base">{final === undefined ? '…' : amountText(final, item.unit)}</strong>}{on && !edit && <button type="button" className="cursor-pointer font-semibold text-gov-green underline" aria-label={`Lower the amount for ${row.farmer_name}`} onClick={() => change(row, {})}>Lower</button>}</>}</div>}</div>
        {edit && on && <div className="grid gap-3 rounded bg-slate-50 p-3 sm:grid-cols-[8rem_1fr_auto] sm:items-end"><label className={aidLabel}>Amount ({item.unit})<input type="number" min={0} max={full(row)} step="any" value={edit.quantity} onChange={(event) => change(row, { quantity: event.target.value })} className={aidField} /></label><label className={aidLabel}>Why is it lower?<input maxLength={300} value={edit.reason} onChange={(event) => change(row, { reason: event.target.value })} className={aidField} /></label><button type="button" className="gov-btn gov-btn-secondary" onClick={() => change(row, null)}>Undo</button></div>}</li>; })}
      {!list.length && <li className="p-3">No farmer to show.</li>}</ul>
    {list.length > 300 && <p>Showing the first 300. Search to see the others.</p>}
    {out.size > 0 && <label className={aidLabel}>Why are {out.size} {out.size === 1 ? 'farmer who qualifies' : 'farmers who qualify'} left out?<input required minLength={10} maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} className={aidField} /></label>}
    {wrong.length > 0 && <p role="alert" className="font-semibold text-red-800">The amount for {wrong[0].farmer_name} must be more than 0 and at most {amountText(wrong[0].amount, item.unit)}.</p>}
    {error && <p role="alert" className="font-semibold text-red-800">{error}</p>}
    <button type="button" className="gov-btn gov-btn-primary min-h-11" disabled={busy || !chosen.length || wrong.length > 0 || share && !shared || out.size > 0 && note.trim().length < 10} onClick={() => void save()}>{busy ? 'Saving…' : `${draft ? 'Save the plan for' : 'Approve'} ${chosen.length} ${chosen.length === 1 ? 'farmer' : 'farmers'}`}</button>
    {draft && <p className="text-gov-muted">This is only a plan. No stock is taken and nothing is given yet.</p>}</>}{!rows && error && <p role="alert" className="font-semibold text-red-800">{error}</p>}</div></OfficeDialog>;
}
