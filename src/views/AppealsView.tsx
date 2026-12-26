import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Download, Plus } from 'lucide-react';
import { FarmPicker, FIELD } from '../components/FarmPicker';
import { OfficeKpiStrip, OfficePanel } from '../components/OfficeFormPrimitives';
import { useApp } from '../context/AppContext';
import { APPEAL_TOPICS } from '../data/incidents';
import type { Appeal, AppealDraft, AppealStatus } from '../data/incidents';
import type { FarmParcel } from '../types';
import { saveCsv } from '../utils/download';
import { decideAppeal, loadAppeals, saveAppeal } from '../utils/fieldReports';
import { PageHead } from './OfficeViews';

const STATUS_STYLE: Record<AppealStatus, string> = { Open: 'bg-amber-100 text-amber-950', 'Under review': 'bg-sky-100 text-sky-950', Accepted: 'bg-emerald-100 text-emerald-950', 'Not accepted': 'bg-slate-100 text-slate-800' };
const message = (reason: unknown) => reason instanceof Error ? reason.message : 'Something went wrong. Try again.';
const day = (value: string) => new Date(value).toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium' });
const isDecided = (row: Appeal) => row.status === 'Accepted' || row.status === 'Not accepted';

function AppealForm({ programs, onSaved, onCancel }: { programs: string[]; onSaved: () => void; onCancel: () => void }) {
  const [id] = useState(() => crypto.randomUUID());
  const [farm, setFarm] = useState<FarmParcel | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const draft = { id, kind: data.get('kind'), topic: data.get('topic'), parcel_id: farm?.tagNumber || '', program_title: String(data.get('program') || ''), details: String(data.get('details') || '').trim() } as AppealDraft;
    if (!farm) return setError('Choose the farmer first.');
    if (draft.details.length < 5) return setError('Write what the farmer said.');
    setBusy(true); setError('');
    try { await saveAppeal(draft); onSaved(); } catch (reason) { setError(message(reason)); } finally { setBusy(false); }
  };
  return <OfficePanel title="New complaint or appeal"><form onSubmit={save} className="space-y-4 text-sm">
    <FarmPicker value={farm} onPick={setFarm} />
    <div className="grid gap-4 sm:grid-cols-3">
      <label className="font-semibold">Type<select name="kind" className={FIELD}><option value="Complaint">Complaint</option><option value="Appeal">Appeal of a decision</option></select></label>
      <label className="font-semibold">About<select name="topic" className={FIELD}>{APPEAL_TOPICS.map((topic) => <option key={topic}>{topic}</option>)}</select></label>
      <label className="font-semibold">Program<select name="program" className={FIELD}><option value="">Not about one program</option>{programs.map((title) => <option key={title}>{title}</option>)}</select></label>
    </div>
    <label className="block font-semibold">What the farmer said<textarea name="details" rows={4} maxLength={2000} className={FIELD} /></label>
    {error && <p role="alert" className="font-semibold text-red-800">{error}</p>}
    <div className="flex flex-wrap gap-2"><button className="gov-btn gov-btn-primary min-h-11" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button><button type="button" className="gov-btn gov-btn-secondary min-h-11" disabled={busy} onClick={onCancel}>Cancel</button></div>
  </form></OfficePanel>;
}

function AppealRow({ row, isAdmin, onChanged }: { row: Appeal; isAdmin: boolean; onChanged: () => Promise<void> }) {
  const [reason, setReason] = useState(row.decision);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const decide = async (status: AppealStatus) => {
    if (status !== 'Under review' && reason.trim().length < 5) return setError('Write the reason first. The farmer has a right to know it.');
    setBusy(true); setError('');
    try { await decideAppeal(row.id, status, reason.trim()); await onChanged(); } catch (failure) { setError(message(failure)); } finally { setBusy(false); }
  };
  return <li className="space-y-3 px-5 py-4 text-sm sm:px-6">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-bold">{row.kind}: {row.topic}</h3><p>{row.farmer_name}, {row.barangay}</p>
      <p className="text-slate-600">{row.program_title && `${row.program_title}. `}Filed {day(row.created_at)} by {row.created_name}</p></div>
      <span className={`rounded-full px-3 py-1 text-xs font-bold ${STATUS_STYLE[row.status]}`}>{row.status}</span></div>
    <p className="max-w-[75ch] whitespace-pre-wrap">{row.details}</p>
    {isDecided(row) ? <p className="max-w-[75ch] whitespace-pre-wrap rounded-lg bg-slate-50 p-3"><strong>Reason:</strong> {row.decision}<span className="block text-slate-600">Decided {row.decided_at && day(row.decided_at)} by {row.decided_by}</span></p> :
      isAdmin && <><label className="block font-semibold">Reason for the decision<textarea rows={2} maxLength={2000} value={reason} onChange={(event) => setReason(event.target.value)} className={FIELD} /></label>
        <div className="flex flex-wrap gap-2">{row.status === 'Open' && <button type="button" disabled={busy} className="gov-btn gov-btn-secondary" onClick={() => void decide('Under review')}>Start review</button>}
          <button type="button" disabled={busy} className="gov-btn gov-btn-primary" onClick={() => void decide('Accepted')}>Accept</button><button type="button" disabled={busy} className="gov-btn gov-btn-secondary" onClick={() => void decide('Not accepted')}>Do not accept</button></div></>}
    {error && <p role="alert" className="font-semibold text-red-800">{error}</p>}
  </li>;
}

/** What farmers dispute about assistance. Staff write it down; the Central Admin decides and must give a reason. */
export function AppealsView() {
  const { permissions, subsidyPrograms } = useApp();
  const [rows, setRows] = useState<Appeal[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [adding, setAdding] = useState(false);
  const [filter, setFilter] = useState('open');
  const refresh = useCallback(async () => { try { setRows(await loadAppeals()); setError(''); setState('ready'); } catch (reason) { setError(message(reason)); setState((old) => old === 'ready' ? old : 'failed'); } }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  const visible = rows.filter((row) => !filter || (filter === 'open' ? !isDecided(row) : row.status === filter));
  const count = (status: AppealStatus) => rows.filter((row) => row.status === status).length;
  return <div className="mx-auto max-w-7xl space-y-6">
    <PageHead title="Complaints and Appeals" text="Record what a farmer disputes about seed, fertilizer or their farm record. Every decision keeps its reason and cannot be changed later.">
      <button type="button" className="gov-btn gov-btn-secondary" disabled={!visible.length} onClick={() => saveCsv('silago-appeals', [['Filed', 'Type', 'About', 'Farmer', 'Farm', 'Barangay', 'Program', 'What the farmer said', 'Status', 'Reason', 'Decided by'],
        ...visible.map((row) => [day(row.created_at), row.kind, row.topic, row.farmer_name, row.parcel_id, row.barangay, row.program_title, row.details, row.status, row.decision, row.decided_by || ''])])}><Download className="h-4 w-4" /> Export CSV</button>
      <button type="button" className="gov-btn gov-btn-primary" disabled={state !== 'ready' || adding} onClick={() => { setAdding(true); setNotice(''); }}><Plus className="h-4 w-4" /> New complaint or appeal</button>
    </PageHead>
    {error && <p role="alert" className="text-sm font-semibold text-red-800">{error}</p>}
    {notice && <p role="status" className="text-sm font-semibold text-emerald-800">{notice}</p>}
    {adding && <AppealForm programs={[...new Set<string>(subsidyPrograms.map((program) => program.title))]} onCancel={() => setAdding(false)} onSaved={() => { setAdding(false); setNotice('Saved. The Central Admin will decide.'); void refresh(); }} />}
    {state === 'ready' && <OfficeKpiStrip items={[{ label: 'Open', value: count('Open'), note: 'Not started' }, { label: 'Under review', value: count('Under review'), note: 'Being checked' }, { label: 'Accepted', value: count('Accepted'), note: 'With a reason' }, { label: 'Not accepted', value: count('Not accepted'), note: 'With a reason' }]} />}
    <OfficePanel title="Records" noPadding>
      <div className="border-b border-gov-line p-5 text-sm"><label className="font-semibold">Status<select value={filter} onChange={(event) => setFilter(event.target.value)} className={`${FIELD} sm:w-60`}><option value="open">Not decided yet</option><option value="">All</option>{Object.keys(STATUS_STYLE).map((name) => <option key={name}>{name}</option>)}</select></label></div>
      {!visible.length ? <p role="status" className="p-6 text-sm">{state === 'loading' ? 'Loading…' : state === 'failed' ? 'Records could not be loaded.' : rows.length ? 'Nothing matches this status.' : 'No complaint or appeal yet.'}</p> :
        <ul aria-label="Complaints and appeals" className="divide-y divide-gov-line">{visible.map((row) => <AppealRow key={row.id + row.status} row={row} isAdmin={permissions.isCentralAdmin} onChanged={refresh} />)}</ul>}
    </OfficePanel>
  </div>;
}
