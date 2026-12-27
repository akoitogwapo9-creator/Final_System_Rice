import { dayText } from '../../data/aidPriority';
import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import type { AidItem } from '../../data/assistance';
import { amountText, manilaToday } from '../../data/assistance';
import type { FarmParcel } from '../../types';
import type { AidVisit } from '../../utils/assistance';
import { aidCall, loadVisits } from '../../utils/assistance';
import { supabaseClient } from '../../utils/supabaseClient';
import { FarmerPicker } from '../FarmerPicker';
import { OfficeDialog } from '../OfficeDialog';
import { aidCard, aidField, aidLabel, WithReason } from './parts';

/** A technician records what was seen in the field. Existing pest reports are only read, never changed. */
export function AssessmentForm({ items, parcels, initial, onClose }: { items: AidItem[]; parcels: FarmParcel[]; initial: FarmParcel | null; onClose: () => void }) {
  const [farm, setFarm] = useState<FarmParcel | null>(initial), [itemId, setItem] = useState(items[0]?.id || ''), [busy, setBusy] = useState(false), [message, setMessage] = useState(''), [done, setDone] = useState(false);
  const [reports, setReports] = useState<{ id: string; topic: string; happened_on: string }[]>([]);
  const item = items.find((entry) => entry.id === itemId);
  useEffect(() => { let active = true; setReports([]); if (farm) void supabaseClient.from('registry_reports').select('id,topic,happened_on').eq('parcel_id', farm.tagNumber).limit(20).then(({ data }) => { if (active && data) setReports(data); }); return () => { active = false; }; }, [farm?.tagNumber]);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!farm || !item) { setMessage('Choose the farmer first.'); return; }
    const form = new FormData(event.currentTarget), text = (name: string) => String(form.get(name) || '').trim();
    setBusy(true); setMessage('');
    try { await aidCall('aid_assess', { visit: { item: item.id, parcel: farm.tagNumber, problem: text('problem'), findings: text('findings'), report: text('report'), seen_on: text('seen_on'), quantity: Number(text('quantity')) } }); setDone(true); }
    catch (reason) { setMessage((reason as Error).message); } finally { setBusy(false); }
  };
  return <OfficeDialog title="Pest assessment" subtitle="Needed before any pesticide is given" onClose={onClose}>{done ? <div className="space-y-4 text-sm"><p role="status" className="rounded-lg bg-emerald-50 p-4 font-semibold text-emerald-950">Sent. The Central Admin must approve it before anything can be given.</p><button type="button" className="gov-btn gov-btn-primary" onClick={onClose}>Close</button></div> :
    <form onSubmit={submit} className="space-y-4 text-sm"><FarmerPicker parcels={parcels} value={farm} onChange={setFarm} />
      <div className="grid gap-4 sm:grid-cols-2"><label className={aidLabel}>Pesticide<select value={itemId} onChange={(event) => setItem(event.target.value)} className={aidField}>{items.map((entry) => <option key={entry.id} value={entry.id}>{entry.generic}</option>)}</select></label>
        <label className={aidLabel}>Date of the visit<input name="seen_on" required type="date" max={manilaToday()} defaultValue={manilaToday()} className={aidField} /></label>
        <label className={aidLabel}>Pest or disease seen<input name="problem" required minLength={3} maxLength={200} className={aidField} /></label>
        <label className={aidLabel}>Amount needed{item && `, at most ${amountText(item.max_qty, item.unit)}`}<input name="quantity" required type="number" min="0.001" step="any" max={item?.max_qty || undefined} className={aidField} /></label></div>
      {reports.length > 0 && <label className={aidLabel}>Related field report (optional)<select name="report" className={aidField}><option value="">None</option>{reports.map((entry) => <option key={entry.id} value={entry.id}>{entry.topic}, {dayText(entry.happened_on)}</option>)}</select></label>}
      <label className={aidLabel}>What did you see, and why is pesticide needed?<textarea name="findings" required minLength={10} maxLength={1500} rows={4} className={aidField} /></label>
      {message && <p role="alert" className="font-semibold text-red-800">{message}</p>}
      <button className="gov-btn gov-btn-primary min-h-11" disabled={busy}>{busy ? 'Sending…' : 'Send for approval'}</button></form>}</OfficeDialog>;
}

/** The Central Admin approves or rejects each visit. */
export function AssessmentList({ items, onChanged }: { items: AidItem[]; onChanged: () => Promise<void> }) {
  const [visits, setVisits] = useState<AidVisit[] | null>(null), [error, setError] = useState('');
  const keys = items.map((item) => item.id).join(',');
  const reload = useCallback(async () => { try { setVisits(await loadVisits(keys ? keys.split(',') : [])); setError(''); } catch (reason) { setError((reason as Error).message); } }, [keys]);
  useEffect(() => { void reload(); }, [reload]);
  const decide = async (visit: AidVisit, approve: boolean, note: string, quantity: number) => { await aidCall('aid_decide_assessment', { assessment: visit.id, approve, quantity, note }); await Promise.all([reload(), onChanged()]); };
  const waiting = (visits || []).filter((visit) => visit.status === 'Submitted');
  return <section aria-label="Pest assessments" className={aidCard}><h3 className="text-lg font-bold">Pest assessments waiting for approval ({waiting.length})</h3>
    {error && <p role="alert" className="mt-2 text-sm text-red-800">{error}</p>}{!visits && !error ? <p role="status" className="mt-2 text-sm">Loading…</p> : !waiting.length && <p className="mt-2 text-sm">None right now. A technician records one from Give.</p>}
    <ul className="divide-y divide-gov-line">{waiting.map((visit) => { const unit = items.find((item) => item.id === visit.item_id)?.unit || ''; return <li key={visit.id} className="space-y-2 py-4 text-sm"><p><strong className="text-base">{visit.farmer_name}</strong>, {visit.barangay}. Seen on {dayText(visit.seen_on)} by {visit.assessed_by}.</p><p><strong>{visit.problem}.</strong> {visit.findings}</p><p>Asked for {amountText(visit.quantity, unit)} of {items.find((item) => item.id === visit.item_id)?.generic}.</p>
      <div className="flex flex-wrap items-start gap-2"><WithReason label="Approve" ask="Basis of the approval" onSave={(note, form) => decide(visit, true, note, Number(form.get('quantity')))}><label className={aidLabel}>Approved amount in {unit}<input name="quantity" required type="number" min="0.001" step="any" max={visit.quantity} defaultValue={visit.quantity} className={aidField} /></label></WithReason>
        <WithReason danger label="Reject" ask="Why is it rejected?" onSave={(note) => decide(visit, false, note, 0)} /></div></li>; })}</ul></section>;
}
