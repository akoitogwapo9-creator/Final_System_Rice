import { useEffect, useState } from 'react';
import { dayText } from '../data/aidPriority';
import type { FormEvent } from 'react';
import { farmerSees, KIND_NAMES, KINDS, STAGES, statusName } from '../data/fieldReports';
import type { FieldReport, ReportKind, ReportStep } from '../data/fieldReports';
import { readMessage } from '../data/farmerMessage';
import { addReport, answerReport, reportDetails } from '../utils/fieldService';
import { smallPhoto } from '../utils/smallPhoto';
import type { FarmParcel } from '../types';
import { FarmerPicker } from './FarmerPicker';
import { OfficeDialog } from './OfficeDialog';
import { OFFICE_INPUT_CLASS } from './OfficeFormPrimitives';

const field = `${OFFICE_INPUT_CLASS} mt-1 !text-sm`;
export const manilaToday = () => new Date(Date.now() + 28800000).toISOString().slice(0, 10);
export const STATUS_TONE: Record<string, string> = { New: 'bg-amber-100 text-amber-950', 'Being checked': 'bg-sky-100 text-sky-950', Confirmed: 'bg-red-100 text-red-900', 'Not confirmed': 'bg-slate-100 text-slate-800', Settled: 'bg-emerald-100 text-emerald-950' };
const at = (time: string) => new Date(time).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' });

export function ReportForm({ first, parcels, barangays, onClose, onSaved }: { first: ReportKind; parcels: FarmParcel[]; barangays: string[]; onClose: () => void; onSaved: (warning: string) => void }) {
  const [kind, setKind] = useState<ReportKind>(first);
  const [farm, setFarm] = useState<FarmParcel | null>(null);
  const [photo, setPhoto] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [id] = useState(() => crypto.randomUUID());
  const ask = KINDS[kind], wide = kind === 'Flood' || kind === 'Pest or disease';
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget), text = (name: string) => String(data.get(name) || '').trim(), number = (name: string) => text(name) === '' ? null : Number(text(name));
    if (!farm && !wide) { setError('Choose the farmer first.'); return; }
    if (farm && ask.area && Number(number('area')) > Number(farm.areaHa || farm.weightKg || Infinity) + 0.01) { setError(`The farm is only ${Number(farm.areaHa || farm.weightKg).toFixed(2)} ha. Check the affected area.`); return; }
    setBusy(true); setError('');
    try {
      onSaved(await addReport({ id, kind, parcel_id: farm?.tagNumber || null, barangay: farm?.barangay || text('barangay'), topic: text('topic'), happened_on: text('date'), severity: text('severity') || 'Medium', area_ha: number('area'), stage: text('stage'), amount: number('amount'), notes: text('notes'), ...(number('depth') !== null && { water_depth_cm: number('depth') }) }, photo, farm?.raiserName));
    } catch (reason) { setError((reason as Error).message); } finally { setBusy(false); }
  };
  return <OfficeDialog title="New field report" onClose={onClose}><form onSubmit={save} className="space-y-4 text-sm">
    <label className="block font-semibold">What are you reporting?<select value={kind} onChange={(event) => setKind(event.target.value as ReportKind)} className={field}>{KIND_NAMES.map((name) => <option key={name}>{name}</option>)}</select></label>
    <FarmerPicker parcels={parcels} value={farm} onChange={setFarm} label={wide ? 'Farmer (leave blank for the whole barangay)' : 'Farmer'} />
    <div className="grid gap-4 sm:grid-cols-2">
      {!farm && wide && <label className="block font-semibold">Barangay<select name="barangay" required defaultValue="" className={field}><option value="" disabled>Choose</option>{barangays.map((name) => <option key={name}>{name}</option>)}</select></label>}
      <label className="block font-semibold">{kind === 'Pest or disease' ? 'Pest or disease' : 'About'}<select key={kind} name="topic" className={field}>{ask.topics.map((name) => <option key={name}>{name}</option>)}</select></label>
      <label className="block font-semibold">Date<input name="date" type="date" required max={manilaToday()} defaultValue={manilaToday()} className={field} /></label>
      {!['Complaint', 'Farm inspection', 'Request', 'Feedback'].includes(kind) && <label className="block font-semibold">How serious?<select name="severity" defaultValue="Medium" className={field}><option value="Low">Small</option><option value="Medium">Moderate</option><option value="High">Severe</option></select></label>}
      {ask.stage && <label className="block font-semibold">Crop stage<select name="stage" className={field}><option value="">Not sure</option>{STAGES.map((name) => <option key={name}>{name}</option>)}</select></label>}
      {ask.area && <label className="block font-semibold">{ask.area}<input name="area" type="number" min="0" max="9999" step="0.01" inputMode="decimal" className={field} /></label>}
      {kind === 'Flood' && <label className="block font-semibold">Water depth (cm), if measured<input name="depth" type="number" min="0" max="2000" step="1" inputMode="numeric" className={field} /><span className="mt-1 block font-normal text-gov-muted">Leave empty if nobody measured it.</span></label>}
      {ask.amount && <label className="block font-semibold">{ask.amount}<input name="amount" type="number" min="0" step="any" inputMode="decimal" className={field} /></label>}</div>
    <label className="block font-semibold">{ask.note}<textarea name="notes" required minLength={5} maxLength={2000} rows={3} className={field} /></label>
    <label className="block font-semibold">Photo (optional)<input type="file" accept="image/*" className="mt-1 block w-full text-sm" onChange={(event) => { const file = event.target.files?.[0]; setPhoto(''); setError(''); if (file) smallPhoto(file).then(setPhoto).catch((reason) => setError(reason.message)); }} /></label>
    {photo && <img src={photo} alt="Photo to be sent" className="max-h-48 rounded border border-gov-line" />}
    {kind === 'Pest or disease' && <p className="rounded-md bg-gov-green-soft p-3">Not sure what it is? Crop Advisor can check a photo. That answer is only a first guess. Field staff confirm it here.</p>}
    {error && <p role="alert" className="text-red-800">{error}</p>}
    <div className="flex justify-end gap-2"><button type="button" className="gov-btn gov-btn-secondary" onClick={onClose}>Cancel</button><button className="gov-btn gov-btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save report'}</button></div></form></OfficeDialog>;
}

/** Saves a text that a farmer made on the farmer page. */
export function FarmerTextForm({ parcels, reports, onClose, onSaved }: { parcels: FarmParcel[]; reports: FieldReport[]; onClose: () => void; onSaved: () => void }) {
  const [pasted, setPasted] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [id] = useState(() => crypto.randomUUID());
  const message = readMessage(pasted), farm = message && parcels.find((parcel) => parcel.tagNumber === message.farm);
  const twice = message && reports.some((row) => row.parcel_id === message.farm && row.kind === message.kind && row.topic === message.topic && row.happened_on === message.date && row.notes === message.notes);
  const problem = !pasted.trim() ? '' : !message ? 'This is not a complete message from the farmer page. Copy the whole text, or use New report.' : !farm ? `Farm ${message.farm} is not in the records.` : twice ? 'This message is already in the list.' : '';
  const save = async (event: FormEvent) => {
    event.preventDefault(); if (!message || !farm || problem) return;
    setBusy(true); setError('');
    try { await addReport({ id, kind: message.kind, parcel_id: farm.tagNumber, barangay: farm.barangay, topic: message.topic, happened_on: message.date, severity: 'Medium', area_ha: null, stage: '', amount: null, notes: message.notes }, '', farm.raiserName, true); onSaved(); }
    catch (reason) { setError((reason as Error).message); } finally { setBusy(false); }
  };
  return <OfficeDialog title="Add a farmer's text" subtitle="For messages made on the farmer page" onClose={onClose}><form onSubmit={save} className="space-y-4 text-sm">
    <label className="block font-semibold">Paste the whole text here<textarea required rows={7} value={pasted} onChange={(event) => setPasted(event.target.value)} className={field} /></label>
    {problem && <p role="alert" className="rounded-md bg-amber-50 p-3 text-amber-950">{problem}</p>}
    {message && farm && !problem && <div className="space-y-2 rounded-md bg-gov-green-soft p-3"><p><strong>{message.kind}, {message.topic}</strong><span className="block">{farm.raiserName}, {farm.barangay}, {dayText(message.date)}</span></p><p>{message.notes}</p>
      <p>{farm.contactNumber ? <>Check that the text came from <strong>{farm.contactNumber}</strong>, the number on record.</> : 'This farmer has no number on record. Call or ask before you act on it.'}</p></div>}
    {error && <p role="alert" className="text-red-800">{error}</p>}
    <div className="flex justify-end gap-2"><button type="button" className="gov-btn gov-btn-secondary" onClick={onClose}>Cancel</button><button className="gov-btn gov-btn-primary" disabled={busy || !message || !farm || Boolean(problem)}>{busy ? 'Saving…' : 'Save message'}</button></div></form></OfficeDialog>;
}

export function ReportDetails({ report, staff, readOnly, onClose, onSaved }: { report: FieldReport; readOnly?: boolean; staff: string[]; onClose: () => void; onSaved: () => void }) {
  const [more, setMore] = useState<{ steps: ReportStep[]; photo: string } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { reportDetails(report.id, report.has_photo).then(setMore).catch((reason) => setError(reason.message)); }, [report]);
  const complaint = report.kind === 'Complaint';
  const results = complaint ? [['Being checked', 'Being checked'], ['Settled', 'Settled'], ['Not confirmed', 'Checked, nothing to correct']] : report.kind === 'Request' ? [['Being checked', 'Being checked'], ['Settled', 'Done, the farmer received it or was helped'], ['Not confirmed', 'Not approved']] :
    report.kind === 'Feedback' ? [['Settled', 'Read'], ['Being checked', 'Being checked']] : [['Being checked', 'Being checked'], ['Confirmed', 'Confirmed in the field'], ['Not confirmed', 'Not confirmed'], ['Settled', 'Settled, no more action']];
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const data = new FormData(event.currentTarget);
    setBusy(true); setError('');
    try { await answerReport(report.id, String(data.get('status')), String(data.get('note') || ''), String(data.get('person') || '')); onSaved(); }
    catch (reason) { setError((reason as Error).message); } finally { setBusy(false); }
  };
  const facts = [['Farmer', report.farmer_name || 'Whole barangay'], ['Barangay', report.barangay], ['Date', dayText(report.happened_on)], [KINDS[report.kind].area, report.area_ha], ['Water depth', report.water_depth_cm == null ? null : `${report.water_depth_cm} cm`], ['Crop stage', report.stage], [KINDS[report.kind].amount, report.amount?.toLocaleString('en-PH')], ['Reported by', report.source === 'Farmer' ? `${report.created_name}, the farmer` : report.created_name], ['Assigned to', report.assigned_to]].filter(([name, value]) => name && value !== null && value !== undefined && value !== '');
  return <OfficeDialog title={report.topic} subtitle={report.kind} onClose={onClose}><div className="space-y-4 text-sm">
    <span className={`inline-block rounded px-2 py-1 font-semibold ${STATUS_TONE[report.status]}`}>{statusName(report.kind, report.status)}</span>
    <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">{facts.map(([name, value]) => <div key={String(name)}><dt className="text-gov-muted">{name}</dt><dd className="font-semibold">{value}</dd></div>)}</dl>
    {report.notes && <p className="whitespace-pre-wrap rounded bg-gov-canvas p-3">{report.notes}</p>}
    {report.has_photo && (more ? more.photo && <img src={more.photo} alt={`Photo of ${report.topic}`} className="max-h-96 rounded border border-gov-line" /> : !error && <p role="status">Loading the photo…</p>)}
    {more && <div><h3 className="font-bold">What was done</h3><ol className="mt-1 divide-y divide-gov-line">{more.steps.map((step) => <li key={step.id} className="py-2"><strong>{statusName(report.kind, step.status)}</strong>{step.note && `. ${step.note}`}<span className="block text-gov-muted">{step.by_name}, {at(step.at)}</span></li>)}</ol></div>}
    {!readOnly && <form onSubmit={save} className="space-y-3 border-t border-gov-line pt-4"><h3 className="font-bold">Add an answer</h3>
      <div className="grid gap-3 sm:grid-cols-2"><label className="block font-semibold">Result<select name="status" defaultValue={report.status === 'New' ? results[0][0] : report.status} className={field}>{results.map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select></label>
        <label className="block font-semibold">Who will handle it?<input name="person" list="report-staff" maxLength={120} defaultValue={report.assigned_to} className={field} /><datalist id="report-staff">{staff.map((name) => <option key={name} value={name} />)}</datalist></label></div>
      <label className="block font-semibold">What was found or done?<textarea name="note" rows={3} maxLength={1000} className={field} /><span className="mt-1 block font-normal text-gov-muted">{farmerSees(report) ? 'The farmer will see this answer.' : 'Your name and the time are saved with it.'}</span></label>
      {error && <p role="alert" className="text-red-800">{error}</p>}
      <button className="gov-btn gov-btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save answer'}</button></form>}</div></OfficeDialog>;
}
