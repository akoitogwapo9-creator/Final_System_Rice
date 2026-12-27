import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useApp } from '../context/AppContext';
import { BARANGAYS, isUserAuthorizedForBarangay } from '../data/barangays';
import { GUIDE_TOPICS, NOTICE_KINDS } from '../data/guides';
import type { Guide } from '../data/guides';
import { FarmerPicker } from '../components/FarmerPicker';
import { OfficeDialog } from '../components/OfficeDialog';
import { OFFICE_INPUT_CLASS } from '../components/OfficeFormPrimitives';
import { manilaToday } from '../components/ReportParts';
import { plainError, RUN_SQL, sendNotice, useRows } from '../utils/fieldService';
import type { Notice } from '../utils/fieldService';
import { supabaseClient, withTimeout } from '../utils/supabaseClient';
import type { FarmParcel } from '../types';
import { PageHead } from './OfficeViews';

const field = `${OFFICE_INPUT_CLASS} mt-1 !text-sm`;
const day = (time: string) => new Date(time).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' });

export function NoticesView() {
  const { currentUser } = useApp();
  const isAdmin = currentUser?.role === 'Central Admin';
  const [part, setPart] = useState<'notices' | 'guides'>('notices');
  return <div className="mx-auto max-w-7xl space-y-6">
    <PageHead title="Notices and Guides" text="Farmers read notices on their own page. Published guides are open to everyone.">
      {([['notices', 'Notices'], ['guides', 'Farming guides']] as const).map(([value, name]) => <button key={value} type="button" aria-pressed={part === value} className={`gov-btn ${part === value ? 'gov-btn-primary' : 'gov-btn-secondary'}`} onClick={() => setPart(value)}>{name}</button>)}</PageHead>
    {part === 'notices' ? <Notices isAdmin={isAdmin} /> : <Guides isAdmin={isAdmin} />}</div>;
}

function Notices({ isAdmin }: { isAdmin: boolean }) {
  const { parcels, currentUser } = useApp();
  const { rows, loaded, missing, error, reload } = useRows<Notice>('registry_notices');
  const own = parcels.filter((parcel) => !parcel.isArchived && isUserAuthorizedForBarangay(currentUser, parcel.barangay));
  const barangays = BARANGAYS.map((item) => item.name).filter((name) => isUserAuthorizedForBarangay(currentUser, name));
  const [kind, setKind] = useState('Announcement');
  const [to, setTo] = useState(isAdmin ? 'all' : 'barangay');
  const [farm, setFarm] = useState<FarmParcel | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [writing, setWriting] = useState(false);
  const [problem, setProblem] = useState('');
  const official = kind === 'Weather' || kind === 'Flood';
  const send = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const form = event.currentTarget, data = new FormData(form), text = (name: string) => String(data.get(name) || '').trim();
    setMessage(''); setProblem('');
    if (to === 'farmer' && !farm) { setProblem('Choose the farmer first.'); return; }
    setBusy(true);
    try { await sendNotice({ kind, title: text('title'), body: text('body'), barangay: to === 'barangay' ? text('barangay') : null, parcel_id: to === 'farmer' ? farm!.tagNumber : null, source: text('source'), valid_until: text('until') || null }); form.reset(); setFarm(null); setWriting(false); setMessage('Sent. The farmers will see it on their page.'); await reload(); }
    catch (reason) { setProblem((reason as Error).message); } finally { setBusy(false); }
  };
  if (missing) return <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">{RUN_SQL}</p>;
  return <>{message && <p role="status" className="rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-sm font-semibold text-emerald-950">{message}</p>}
    {writing && <form onSubmit={send} aria-label="New notice" className="space-y-4 rounded-lg border border-gov-line bg-white p-4 text-sm sm:p-5"><h2 className="text-lg font-bold">Write a notice</h2>
    <div className="grid gap-4 sm:grid-cols-2"><label className="block font-semibold">About<select value={kind} onChange={(event) => setKind(event.target.value)} className={field}>{NOTICE_KINDS.map((name) => <option key={name}>{name}</option>)}</select></label>
      <label className="block font-semibold">Who should see it?<select value={to} onChange={(event) => setTo(event.target.value)} className={field}>{isAdmin && <option value="all">Every farmer</option>}<option value="barangay">One barangay</option><option value="farmer">One farmer</option></select></label></div>
    {to === 'barangay' && <label className="block font-semibold">Barangay<select name="barangay" required defaultValue="" className={field}><option value="" disabled>Choose</option>{barangays.map((name) => <option key={name}>{name}</option>)}</select></label>}
    {to === 'farmer' && <FarmerPicker parcels={own} value={farm} onChange={setFarm} />}
    <label className="block font-semibold">Title<input name="title" required minLength={3} maxLength={120} className={field} /></label>
    <label className="block font-semibold">Message<textarea name="body" required rows={4} maxLength={1500} className={field} /></label>
    <div className="grid gap-4 sm:grid-cols-2"><label className="block font-semibold">{official ? 'Where is this from? (required)' : 'Where is this from? (optional)'}<input name="source" required={official} maxLength={200} placeholder={official ? 'PAGASA bulletin number and time' : ''} className={field} /></label>
      <label className="block font-semibold">Good until (optional)<input name="until" type="date" min={manilaToday()} className={field} /></label></div>
    {official && <p>Copy storm and flood warnings only from <a className="font-semibold text-gov-green underline" href="https://www.pagasa.dost.gov.ph" target="_blank" rel="noreferrer">PAGASA</a> or the MDRRMO. This system does not receive PAGASA bulletins by itself.</p>}
    <p className="text-gov-muted">Farmers see it on their page. Text messages (SMS) are not connected.</p>
    {problem && <p role="alert" className="text-red-800">{problem}</p>}
    <div className="flex flex-wrap gap-2"><button className="gov-btn gov-btn-primary min-h-11" disabled={busy}>{busy ? 'Sending…' : 'Send notice'}</button><button type="button" className="gov-btn gov-btn-secondary min-h-11" onClick={() => setWriting(false)}>Cancel</button></div></form>}
    <section aria-label="Sent notices" className="rounded-lg border border-gov-line bg-white"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-gov-line p-4"><h2 className="text-lg font-bold">Sent notices ({rows.length})</h2>{!writing && <button type="button" className="gov-btn gov-btn-primary" onClick={() => { setMessage(''); setProblem(''); setWriting(true); }}>Write a notice</button>}</div>
      {error ? <p role="alert" className="p-4 text-sm text-red-800">{error}</p> : !loaded ? <p role="status" className="p-4 text-sm">Loading…</p> : !rows.length ? <p className="p-4 text-sm">Nothing was sent yet.</p> : <ul className="max-h-[32rem] divide-y divide-gov-line overflow-auto">{rows.slice(0, 200).map((row) => <li key={row.id} className="p-4 text-sm"><strong className="text-base">{row.title}</strong><p className="whitespace-pre-wrap">{row.body}</p>
        <p className="mt-1 text-gov-muted">{row.kind}, to {row.parcel_id ? parcels.find((parcel) => parcel.tagNumber === row.parcel_id)?.raiserName || 'one farmer' : row.barangay || 'every farmer'}. {row.created_name}, {day(row.created_at)}.{row.source && ` Source: ${row.source}.`}{row.valid_until && ` Good until ${row.valid_until}.`}</p></li>)}</ul>}</section></>;
}

function Guides({ isAdmin }: { isAdmin: boolean }) {
  const [rows, setRows] = useState<Guide[] | null>(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<Partial<Guide> | null>(null);
  const [asking, setAsking] = useState('');
  const load = useCallback(async () => {
    setError('');
    try {
      const { data, error: failed } = await withTimeout(supabaseClient.from('registry_guides').select('*').order('topic').order('title'), 20000, 'The guides are taking too long to load. Check the internet.');
      if (failed) setError(plainError(failed, 'The guides could not be loaded. Check the internet.').message); else setRows(data || []);
    } catch (reason) { setError((reason as Error).message); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const data = new FormData(event.currentTarget), text = (name: string) => String(data.get(name) || '').trim();
    const guide = { topic: text('topic'), title: text('title'), body: text('body'), source: text('source'), published: data.has('published') };
    const { error: failed } = editing?.id ? await supabaseClient.from('registry_guides').update(guide).eq('id', editing.id) : await supabaseClient.from('registry_guides').insert(guide);
    if (failed) { setError(plainError(failed).message); return; }
    setEditing(null); await load();
  };
  const remove = async (id: string) => { const { error: failed } = await supabaseClient.from('registry_guides').delete().eq('id', id); setAsking(''); if (failed) setError(plainError(failed, 'The guide was not deleted.').message); else await load(); };
  return <section aria-label="Farming guides" className="space-y-4 rounded-lg border border-gov-line bg-white p-4 text-sm sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-bold">Farming guides</h2>{isAdmin && rows && <button type="button" className="gov-btn gov-btn-primary" onClick={() => { setError(''); setEditing({}); }}>Add a guide</button>}</div>
    <p>Published guides are open to everyone on the landing page. Write only advice the MAO has checked, with its source.</p>
    {error && !editing && <div className="space-y-3"><p role="alert" className="text-red-800">{error}</p>{!rows && <button type="button" className="gov-btn gov-btn-secondary" onClick={() => void load()}>Try again</button>}</div>}
    {!rows ? !error && <p role="status">Loading…</p> : !rows.length ? <p>No guide yet.</p> : <ul className="divide-y divide-gov-line">{rows.map((guide) => <li key={guide.id} className="flex flex-wrap items-start justify-between gap-3 py-3"><div className="min-w-0 flex-1"><strong className="text-base">{guide.title}</strong><p className="text-gov-muted">{guide.topic}, {guide.published ? 'published' : 'draft, not shown to farmers'}. Source: {guide.source}.</p><p className="mt-1 line-clamp-2">{guide.body}</p></div>
      {isAdmin && <div className="flex gap-2">{asking === guide.id ? <><button type="button" className="gov-btn gov-btn-secondary" onClick={() => void remove(guide.id)}>Yes, delete it</button><button type="button" className="gov-btn gov-btn-secondary" onClick={() => setAsking('')}>Keep it</button></> : <><button type="button" className="gov-btn gov-btn-secondary" onClick={() => { setError(''); setEditing(guide); }}>Edit</button><button type="button" className="gov-btn gov-btn-secondary" onClick={() => setAsking(guide.id)}>Delete</button></>}</div>}</li>)}</ul>}
    {editing && <OfficeDialog title={editing.id ? 'Edit the guide' : 'Add a guide'} onClose={() => setEditing(null)}><form onSubmit={save} className="space-y-4 text-sm">
      <label className="block font-semibold">Topic<select name="topic" defaultValue={editing.topic || GUIDE_TOPICS[0]} className={field}>{GUIDE_TOPICS.map((name) => <option key={name}>{name}</option>)}</select></label>
      <label className="block font-semibold">Title<input name="title" required minLength={3} maxLength={140} defaultValue={editing.title} className={field} /></label>
      <label className="block font-semibold">Guide<textarea name="body" required minLength={10} maxLength={6000} rows={8} defaultValue={editing.body} className={field} /></label>
      <label className="block font-semibold">Source<input name="source" required minLength={3} maxLength={200} defaultValue={editing.source} placeholder="For example PhilRice, DA or MAO Silago" className={field} /></label>
      <label className="flex items-start gap-2"><input type="checkbox" name="published" className="mt-1" defaultChecked={editing.published} /> Show it to farmers now</label>
      {error && <p role="alert" className="text-red-800">{error}</p>}
      <div className="flex justify-end gap-2"><button type="button" className="gov-btn gov-btn-secondary" onClick={() => setEditing(null)}>Cancel</button><button className="gov-btn gov-btn-primary">Save guide</button></div></form></OfficeDialog>}</section>;
}
