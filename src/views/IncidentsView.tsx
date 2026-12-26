import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Download, Plus, Printer } from 'lucide-react';
import { FarmPicker, farmArea, FIELD, todayInManila } from '../components/FarmPicker';
import { OfficeKpiStrip, OfficePanel } from '../components/OfficeFormPrimitives';
import { useApp } from '../context/AppContext';
import { cropStage, PESTS, STAGES } from '../data/cropGuide';
import { draftProblem, incidentSummary, isActive, nextStatuses, problemKind } from '../data/incidents';
import type { Incident, IncidentDraft, IncidentKind, IncidentStatus } from '../data/incidents';
import { calculateCropGrowthStage } from '../data/riceVarieties';
import type { FarmParcel } from '../types';
import { saveCsv } from '../utils/download';
import { loadIncidents, photoLink, saveIncident, setIncidentStatus, smallPhoto } from '../utils/fieldReports';
import { printOfficeDocument } from '../utils/officeDistribution';
import { PageHead } from './OfficeViews';

const KINDS: IncidentKind[] = ['Flood', 'Pest', 'Disease'];
const STATUS_STYLE: Record<IncidentStatus, string> = { Reported: 'bg-amber-100 text-amber-950', Inspected: 'bg-sky-100 text-sky-950', Confirmed: 'bg-red-100 text-red-900', 'Ruled out': 'bg-slate-100 text-slate-800', Resolved: 'bg-emerald-100 text-emerald-950' };
const ACTION: Partial<Record<IncidentStatus, string>> = { Inspected: 'Mark as inspected', Confirmed: 'Confirm', 'Ruled out': 'Rule out', Resolved: 'Mark as resolved' };
const message = (reason: unknown) => reason instanceof Error ? reason.message : 'Something went wrong. Try again.';
const stageOf = (parcel: FarmParcel) => {
  if (!parcel.plantingDate) return '';
  const id = cropStage(calculateCropGrowthStage(parcel.plantingDate, parcel.variety || parcel.breed));
  return STAGES.find(([stage]) => stage === id)?.[1][0] || '';
};

function ReportForm({ onSaved, onCancel }: { onSaved: () => void; onCancel: () => void }) {
  const [id] = useState(() => crypto.randomUUID());
  const [farm, setFarm] = useState<FarmParcel | null>(null);
  const [kind, setKind] = useState<IncidentKind>('Flood');
  const [stage, setStage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const problems = PESTS.filter((pest) => problemKind(pest.id) === kind).map((pest) => pest.name[0]);
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = (name: string) => String(data.get(name) || '').trim();
    const number = (name: string) => text(name) === '' ? null : Number(text(name));
    const draft: IncidentDraft = { id, kind, problem: kind === 'Flood' ? 'Flood' : text('problem') === 'Other' ? text('other') : text('problem'), parcel_id: farm?.tagNumber || '', incident_date: text('date'), affected_ha: number('affected') || 0,
      water_level_cm: kind === 'Flood' ? number('water') : null, crop_stage: stage, damage_percent: number('damage'), details: text('details'), recommendation: text('recommendation'), photo_path: null };
    const wrong = draftProblem(draft, farm ? farmArea(farm) : 0, todayInManila());
    if (wrong) return setError(wrong);
    setBusy(true); setError('');
    try {
      const file = data.get('photo');
      await saveIncident(draft, file instanceof File && file.size ? await smallPhoto(file) : null);
      onSaved();
    } catch (reason) { setError(message(reason)); } finally { setBusy(false); }
  };
  const [problem, setProblem] = useState('');
  return <OfficePanel title="New field report"><form onSubmit={save} noValidate className="space-y-4 text-sm">
    <div role="group" aria-label="What happened" className="flex flex-wrap gap-2">{KINDS.map((value) => <button key={value} type="button" aria-pressed={kind === value} onClick={() => { setKind(value); setProblem(''); }} className={`gov-btn min-h-11 ${kind === value ? 'gov-btn-primary' : 'gov-btn-secondary'}`}>{value}</button>)}</div>
    <FarmPicker value={farm} onPick={(parcel) => { setFarm(parcel); setStage(parcel ? stageOf(parcel) : ''); }} />
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {kind !== 'Flood' && <label className="font-semibold">Suspected {kind.toLowerCase()}<select name="problem" value={problem} onChange={(event) => setProblem(event.target.value)} className={FIELD}><option value="">Choose one</option>{problems.map((name) => <option key={name}>{name}</option>)}<option>Other</option></select></label>}
      {kind !== 'Flood' && problem === 'Other' && <label className="font-semibold">What is it?<input name="other" maxLength={120} className={FIELD} /></label>}
      <label className="font-semibold">Date it happened<input type="date" name="date" max={todayInManila()} defaultValue={todayInManila()} className={FIELD} /></label>
      <label className="font-semibold">Affected area (ha)<input type="number" name="affected" min="0.01" step="0.01" inputMode="decimal" className={FIELD} /></label>
      {kind === 'Flood' && <label className="font-semibold">Water level (cm), if measured<input type="number" name="water" min="0" inputMode="decimal" className={FIELD} /></label>}
      <label className="font-semibold">Estimated damage (%), if known<input type="number" name="damage" min="0" max="100" inputMode="decimal" className={FIELD} /></label>
      <label className="font-semibold">Crop stage<select value={stage} onChange={(event) => setStage(event.target.value)} className={FIELD}><option value="">Not known</option>{STAGES.map(([value, name]) => <option key={value}>{name[0]}</option>)}</select></label>
      <label className="font-semibold">Photo<input type="file" name="photo" accept="image/*" className={FIELD} /></label>
    </div>
    <label className="block font-semibold">What was seen<textarea name="details" rows={3} maxLength={2000} className={FIELD} /></label>
    <label className="block font-semibold">Recommended action<textarea name="recommendation" rows={2} maxLength={2000} className={FIELD} /></label>
    {error && <p role="alert" className="font-semibold text-red-800">{error}</p>}
    <div className="flex flex-wrap gap-2"><button className="gov-btn gov-btn-primary min-h-11" disabled={busy}>{busy ? 'Saving…' : 'Save report'}</button><button type="button" className="gov-btn gov-btn-secondary min-h-11" disabled={busy} onClick={onCancel}>Cancel</button></div>
  </form></OfficePanel>;
}

function Report({ row, isAdmin, onChanged, onOpenMap }: { row: Incident; isAdmin: boolean; onChanged: () => Promise<void>; onOpenMap?: () => void }) {
  const [advice, setAdvice] = useState(row.recommendation);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [photo, setPhoto] = useState('');
  const steps = nextStatuses(row.status, isAdmin);
  const run = async (work: () => Promise<void>) => { setBusy(true); setError(''); try { await work(); } catch (reason) { setError(message(reason)); } finally { setBusy(false); } };
  return <li className="space-y-3 px-5 py-4 text-sm sm:px-6">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-bold">{row.kind === 'Flood' ? 'Flood' : `${row.kind}: ${row.problem}`}</h3><p>{row.farmer_name}, {row.barangay}</p>
      <p className="text-slate-600">{row.incident_date}. {Number(row.affected_ha)} ha affected{row.water_level_cm !== null && `, water ${Number(row.water_level_cm)} cm`}{row.damage_percent !== null && `, about ${Number(row.damage_percent)}% damage`}{row.crop_stage && `. ${row.crop_stage}`}</p>
      <p className="text-slate-600">Reported by {row.created_name}{row.reviewed_by && `, reviewed by ${row.reviewed_by}`}</p></div>
      <span className={`rounded-full px-3 py-1 text-xs font-bold ${STATUS_STYLE[row.status]}`}>{row.status}</span></div>
    {row.details && <p className="max-w-[75ch] whitespace-pre-wrap">{row.details}</p>}
    {steps.length ? <label className="block font-semibold">Recommended action<textarea rows={2} maxLength={2000} value={advice} onChange={(event) => setAdvice(event.target.value)} className={FIELD} /></label> : row.recommendation && <p className="max-w-[75ch] whitespace-pre-wrap"><strong>Recommended action:</strong> {row.recommendation}</p>}
    {photo && <img src={photo} alt={`${row.problem} at the farm of ${row.farmer_name}`} className="max-h-80 rounded-lg" />}
    {error && <p role="alert" className="font-semibold text-red-800">{error}</p>}
    <div className="flex flex-wrap gap-2">{steps.map((status) => <button key={status} type="button" disabled={busy} className={`gov-btn ${status === 'Ruled out' ? 'gov-btn-secondary' : 'gov-btn-primary'}`} onClick={() => void run(async () => { await setIncidentStatus(row.id, status, advice.trim()); await onChanged(); })}>{ACTION[status]}</button>)}
      {row.photo_path && !photo && <button type="button" disabled={busy} className="gov-btn gov-btn-secondary" onClick={() => void run(async () => setPhoto(await photoLink(row.photo_path!)))}>Show photo</button>}
      {onOpenMap && <button type="button" className="gov-btn gov-btn-secondary" onClick={onOpenMap}>See on map</button>}</div>
  </li>;
}

/** Flood, pest and disease reports from the field. A report is not a fact until the Central Admin confirms it. */
export function IncidentsView({ onOpenMap }: { onOpenMap: (parcel: FarmParcel) => void }) {
  const { parcels, permissions } = useApp();
  const [rows, setRows] = useState<Incident[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState('');
  const [status, setStatus] = useState('active');
  const [barangay, setBarangay] = useState('');
  const refresh = useCallback(async () => { try { setRows(await loadIncidents()); setError(''); setState('ready'); } catch (reason) { setError(message(reason)); setState((old) => old === 'ready' ? old : 'failed'); } }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  const visible = rows.filter((row) => (!kind || row.kind === kind) && (!barangay || row.barangay === barangay) && (!status || (status === 'active' ? isActive(row) : row.status === status)));
  const summary = useMemo(() => incidentSummary(rows), [rows]);
  const confirmed = (name: IncidentKind) => rows.filter((row) => row.kind === name && row.status === 'Confirmed').length;
  const table = () => [['Date', 'Kind', 'Problem', 'Farmer', 'Farm', 'Barangay', 'Affected (ha)', 'Water level (cm)', 'Damage (%)', 'Crop stage', 'Status', 'Reported by', 'Reviewed by', 'Recommended action'],
    ...visible.map((row) => [row.incident_date, row.kind, row.problem, row.farmer_name, row.parcel_id, row.barangay, Number(row.affected_ha), row.water_level_cm ?? '', row.damage_percent ?? '', row.crop_stage, row.status, row.created_name, row.reviewed_by || '', row.recommendation])];
  const print = () => { try { printOfficeDocument({ title: 'Flood, Pest and Disease Incident Report', landscape: true, signatories: ['Prepared by', 'Municipal Agriculturist'], sections: [
    { title: `By barangay, as of ${todayInManila()}`, rows: [['Barangay', 'Confirmed floods', 'Confirmed pests', 'Confirmed diseases', 'Confirmed area (ha)', 'Waiting for review'], ...summary.map((row) => [row.barangay, row.Flood, row.Pest, row.Disease, row.confirmedHa, row.waiting])] },
    { title: 'Reports', rows: table().map((row) => [...row.slice(0, 7), ...row.slice(8, 11)]) }] }); } catch (reason) { setError(message(reason)); } };
  return <div className="mx-auto max-w-7xl space-y-6">
    <PageHead title="Field Incidents" text="Flood, pest and disease reports from the field. A report counts as confirmed only after the office reviews it.">
      <button type="button" className="gov-btn gov-btn-secondary" disabled={!visible.length} onClick={() => saveCsv('silago-field-incidents', table())}><Download className="h-4 w-4" /> Export CSV</button>
      <button type="button" className="gov-btn gov-btn-secondary" disabled={!visible.length} onClick={print}><Printer className="h-4 w-4" /> Print report</button>
      <button type="button" className="gov-btn gov-btn-primary" disabled={state !== 'ready' || adding} onClick={() => { setAdding(true); setNotice(''); }}><Plus className="h-4 w-4" /> New report</button>
    </PageHead>
    {error && <p role="alert" className="text-sm font-semibold text-red-800">{error}</p>}
    {notice && <p role="status" className="text-sm font-semibold text-emerald-800">{notice}</p>}
    {adding && <ReportForm onCancel={() => setAdding(false)} onSaved={() => { setAdding(false); setNotice('Report saved. It now waits for review.'); void refresh(); }} />}
    {state === 'ready' && <OfficeKpiStrip items={[{ label: 'Waiting for review', value: rows.filter((row) => row.status === 'Reported' || row.status === 'Inspected').length, note: 'Not confirmed yet' }, ...KINDS.map((name) => ({ label: `${name === 'Disease' ? 'Diseases' : name + 's'}`, value: confirmed(name), note: 'Confirmed and still open' }))]} />}
    <OfficePanel title="Reports" noPadding>
      <div className="grid gap-3 border-b border-gov-line p-5 text-sm sm:grid-cols-3">
        <label className="font-semibold">Kind<select value={kind} onChange={(event) => setKind(event.target.value)} className={FIELD}><option value="">All kinds</option>{KINDS.map((name) => <option key={name}>{name}</option>)}</select></label>
        <label className="font-semibold">Status<select value={status} onChange={(event) => setStatus(event.target.value)} className={FIELD}><option value="active">Still open</option><option value="">All</option>{Object.keys(STATUS_STYLE).map((name) => <option key={name}>{name}</option>)}</select></label>
        <label className="font-semibold">Barangay<select value={barangay} onChange={(event) => setBarangay(event.target.value)} className={FIELD}><option value="">All barangays</option>{[...new Set(rows.map((row) => row.barangay))].sort().map((name) => <option key={name}>{name}</option>)}</select></label>
      </div>
      {!visible.length ? <p role="status" className="p-6 text-sm">{state === 'loading' ? 'Loading reports…' : state === 'failed' ? 'Reports could not be loaded.' : rows.length ? 'No report matches these filters.' : 'No report yet.'}</p> :
        <ul aria-label="Field reports" className="divide-y divide-gov-line">{visible.slice(0, 200).map((row) => { const parcel = parcels.find((item) => item.tagNumber === row.parcel_id); return <Report key={row.id + row.status} row={row} isAdmin={permissions.isCentralAdmin} onChanged={refresh} onOpenMap={parcel && (() => onOpenMap(parcel))} />; })}</ul>}
      {visible.length > 200 && <p className="p-5 text-sm">Showing the newest 200 of {visible.length}. Use the filters or export to see the rest.</p>}
    </OfficePanel>
  </div>;
}
