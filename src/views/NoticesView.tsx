import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Archive, ArchiveRestore, ChevronDown, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { dayText, matchesWords } from '../data/aidPriority';
import { BARANGAYS, isUserAuthorizedForBarangay } from '../data/barangays';
import { GUIDE_TOPICS, NOTICE_KINDS } from '../data/guides';
import type { Guide } from '../data/guides';
import { FarmerPicker } from '../components/FarmerPicker';
import { OfficeDialog } from '../components/OfficeDialog';
import { OFFICE_INPUT_CLASS } from '../components/OfficeFormPrimitives';
import { ActionMenu } from '../components/RecordMenus';
import { manilaToday } from '../components/ReportParts';
import { useRows } from '../utils/fieldService';
import type { Notice } from '../utils/fieldService';
import { addNotice, addNoticeFile, farmerNoticesInstalled, changeNotice, deleteGuide, deleteNotice, dropNoticeFile, loadGuides, noticeFileLink, noticeFileProblem, NOTICE_FILE_TYPES, isPhotoText, saveGuide } from '../utils/notices';
import type { NoticeStatus, PublicNotice } from '../utils/notices';
import { publicBehind, publishPosts } from '../utils/publicPosts';
import { withTimeout } from '../utils/supabaseClient';
import type { FarmParcel } from '../types';
import { PageHead } from './OfficeViews';

type Row = Notice & Omit<PublicNotice, keyof Notice> & { status: NoticeStatus; created_by: string | null };
const field = `${OFFICE_INPUT_CLASS} mt-1 !text-sm`;
const day = (time: string) => new Date(time).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' });
const ended = (row: Pick<Row, 'valid_until'>) => Boolean(row.valid_until && row.valid_until < manilaToday());
/** One word for what a farmer can see now. */
const stateOf = (row: Row) => row.status === 'Published' && ended(row) ? 'Ended' : row.status;
const TONES: Record<string, string> = { Published: 'bg-emerald-100 text-emerald-950', Draft: 'bg-amber-100 text-amber-950', Ended: 'bg-slate-200 text-slate-900', Archived: 'bg-slate-200 text-slate-900' };
const Mark = ({ text }: { text: string }) => <span className={`rounded px-2 py-0.5 text-sm font-semibold ${TONES[text]}`}>{text}</span>;
const Done = ({ text }: { text: string }) => text ? <p role="status" className="rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-sm font-semibold text-emerald-950">{text}</p> : null;
const Failed = ({ text, again }: { text: string; again: () => void }) => <div className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"><p role="alert">{text}</p><button type="button" className="gov-btn gov-btn-secondary" onClick={again}>Try again</button></div>;

/** Sends published posts to the page farmers read, and says when that page is behind. */
function usePublish(isAdmin: boolean) {
  const { updateLandingPageConfig, flushAdminSettings } = useApp();
  const [behind, setBehind] = useState(false);
  const check = useCallback(() => { if (isAdmin) publicBehind().then(setBehind).catch(() => {}); }, [isAdmin]);
  useEffect(check, [check]);
  const publish = async () => { if (!isAdmin) return; try { await publishPosts(updateLandingPageConfig, flushAdminSettings); setBehind(false); } catch (reason) { setBehind(true); throw reason; } };
  return { behind, publish };
}
const Behind = ({ busy, onClick }: { busy: boolean; onClick: () => void }) => <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"><p>Farmers do not see your newest changes yet.</p><button type="button" className="gov-btn gov-btn-secondary" disabled={busy} onClick={onClick}>{busy ? 'Updating…' : 'Update the farmer page'}</button></div>;

export function NoticesView() {
  const { currentUser } = useApp();
  const isAdmin = currentUser?.role === 'Central Admin';
  const [part, setPart] = useState<'notices' | 'guides'>('notices');
  return <div className="mx-auto max-w-7xl space-y-6">
    <PageHead title="Notices and Guides" text="Write to farmers. They read published notices on the farmer page, and published guides on the landing page too.">
      {([['notices', 'Notices'], ['guides', 'Farming guides']] as const).map(([value, name]) => <button key={value} type="button" aria-pressed={part === value} className={`gov-btn ${part === value ? 'gov-btn-primary' : 'gov-btn-secondary'}`} onClick={() => setPart(value)}>{name}</button>)}</PageHead>
    {part === 'notices' ? <Notices isAdmin={isAdmin} /> : <Guides isAdmin={isAdmin} />}</div>;
}

function Notices({ isAdmin }: { isAdmin: boolean }) {
  const { parcels } = useApp();
  const { rows, loaded, kept, error, reload } = useRows<Row>('registry_notices');
  const { behind, publish } = usePublish(isAdmin);
  const [show, setShow] = useState('');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Row | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [problem, setProblem] = useState('');
  const run = async (work: () => Promise<void>, done: string) => {
    setBusy(true); setMessage(''); setProblem('');
    try { await work(); setDeleting(null); await reload(); await publish(); setMessage(done); } catch (reason) { setProblem((reason as Error).message); } finally { setBusy(false); }
  };
  const set = (row: Row, status: NoticeStatus, done: string) => void run(() => changeNotice(row.id, { status }), done);
  const forWhom = (row: Row) => row.parcel_id ? parcels.find((parcel) => parcel.tagNumber === row.parcel_id)?.raiserName || 'One farmer' : row.barangay || 'Every farmer';
  const count = (state: string) => rows.filter((row) => !state || stateOf(row) === state).length;
  const found = rows.filter((row) => (!show || stateOf(row) === show) && matchesWords(`${row.title} ${row.body} ${row.kind} ${forWhom(row)}`, query));
  return <><Done text={message} />{behind && !busy && <Behind busy={busy} onClick={() => void run(async () => {}, 'The farmer page is up to date.')} />}{problem && <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm font-semibold text-red-900">{problem}</p>}
    <section aria-label="Notices" className="rounded-lg border border-gov-line bg-white text-sm">
      <div className="flex flex-wrap items-end gap-3 border-b border-gov-line p-4"><label className="grow font-semibold sm:max-w-xs">Find a notice<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} className={field} /></label>
        <label className="font-semibold">Show<select value={show} onChange={(event) => setShow(event.target.value)} className={field}><option value="">All ({count('')})</option>{['Published', 'Draft', 'Ended', 'Archived'].map((state) => <option key={state} value={state}>{state} ({count(state)})</option>)}</select></label>
        {(isAdmin || !kept) && <button type="button" className="gov-btn gov-btn-primary min-h-11 sm:ml-auto" onClick={() => { setMessage(''); setProblem(''); setEditing('new'); }}>Write a notice</button>}</div>
      {error ? <div className="p-4"><Failed text={error} again={() => void reload()} /></div> : !loaded ? <p role="status" className="p-4">Loading…</p> : !found.length ? <p className="p-4">{rows.length ? 'No notice matches.' : isAdmin || !kept ? 'No notice yet. Press “Write a notice” to make the first one.' : 'No notice yet.'}</p> :
        <ul className="divide-y divide-gov-line">{found.slice(0, 200).map((row) => <li key={row.id} className="flex flex-col gap-3 p-4 lg:flex-row lg:items-start lg:justify-between"><div className="min-w-0 max-w-3xl">
          <h2 className="flex flex-wrap items-center gap-2 text-base font-bold">{row.title} <Mark text={stateOf(row)} /></h2>
          <p className="text-gov-muted">{row.kind}, for {forWhom(row)}{row.event_on && `. Activity on ${dayText(row.event_on)}`}{row.valid_until && `. Good until ${dayText(row.valid_until)}`}</p>
          <p className="mt-1 whitespace-pre-wrap">{row.body}</p>
          {row.attachment_path && (isPhotoText(row.attachment_path) ? <img src={row.attachment_path} alt={`Photo of ${row.title}`} className="mt-2 max-h-40 rounded border border-gov-line" /> : <p className="mt-1"><a className="font-semibold text-gov-green underline" href={noticeFileLink(row.attachment_path)} target="_blank" rel="noreferrer">Open the file{row.attachment_name && `: ${row.attachment_name}`}</a></p>)}
          <p className="mt-1 text-gov-muted">{row.created_name}, {day(row.created_at)}.{row.source && ` Source: ${row.source}.`}</p></div>
          {isAdmin && row.created_by !== null && <div className="flex shrink-0 flex-wrap gap-2">
            <button type="button" className="gov-btn gov-btn-secondary" disabled={busy} onClick={() => { setMessage(''); setProblem(''); setEditing(row); }}>Edit</button>
            {row.status === 'Published' ? <button type="button" className="gov-btn gov-btn-secondary" disabled={busy} onClick={() => set(row, 'Draft', 'Unpublished. Farmers no longer see it.')}>Unpublish</button>
              : <button type="button" className="gov-btn gov-btn-primary" disabled={busy} onClick={() => set(row, 'Published', ended(row) ? 'Published, but its “Good until” day has passed. Edit the date so farmers can see it.' : 'Published. Farmers can read it now.')}>Publish</button>}
            <ActionMenu label={`More for ${row.title}`} className="gov-btn gov-btn-secondary" groups={[{ items: [
              row.status === 'Archived' ? { label: 'Move back to drafts', icon: ArchiveRestore, onSelect: () => set(row, 'Draft', 'Moved back to drafts.') } : { label: 'Archive', icon: Archive, onSelect: () => set(row, 'Archived', 'Archived. It is kept here, and farmers no longer see it.') },
              { label: 'Delete', icon: Trash2, tone: 'text-red-800', onSelect: () => { setMessage(''); setProblem(''); setDeleting(row); } }] }]}>More <ChevronDown className="h-4 w-4" /></ActionMenu></div>}</li>)}</ul>}</section>
    {editing && <NoticeForm row={editing === 'new' ? null : editing} isAdmin={isAdmin} photosOnly={kept} onClose={() => setEditing(null)} onSaved={(text) => { setEditing(null); void run(async () => {}, text); }} />}
    {deleting && <OfficeDialog title="Delete this notice?" onClose={() => setDeleting(null)}><div className="space-y-4 text-sm"><p><strong>{deleting.title}</strong></p><p>It will be gone for good, with its file. To only hide it from farmers, archive it instead.</p>{problem && <p role="alert" className="text-red-800">{problem}</p>}
      <div className="flex flex-wrap justify-end gap-2"><button type="button" className="gov-btn gov-btn-secondary" onClick={() => setDeleting(null)}>Keep it</button><button type="button" className="gov-btn gov-btn-danger" disabled={busy} onClick={() => void run(() => deleteNotice(deleting), 'The notice was deleted.')}>{busy ? 'Deleting…' : 'Yes, delete it'}</button></div></div></OfficeDialog>}</>;
}

function NoticeForm({ row, isAdmin, photosOnly, onClose, onSaved }: { row: Row | null; isAdmin: boolean; /** There is no place for PDF files yet. */ photosOnly: boolean; onClose: () => void; onSaved: (message: string) => void }) {
  const { parcels, currentUser } = useApp();
  const own = parcels.filter((parcel) => !parcel.isArchived && isUserAuthorizedForBarangay(currentUser, parcel.barangay));
  const barangays = BARANGAYS.map((item) => item.name).filter((name) => isUserAuthorizedForBarangay(currentUser, name));
  const [kind, setKind] = useState(row?.kind || 'Announcement');
  const [to, setTo] = useState(row ? row.parcel_id ? 'farmer' : row.barangay ? 'barangay' : 'all' : isAdmin ? 'all' : 'barangay');
  const [farm, setFarm] = useState<FarmParcel | null>(null);
  const [cards, setCards] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [keepFile, setKeepFile] = useState(Boolean(row?.attachment_path));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const official = kind === 'Weather' || kind === 'Flood';
  useEffect(() => { let active = true; if (!row) farmerNoticesInstalled().then((ready) => { if (active) setCards(ready); }).catch(() => {}); return () => { active = false; }; }, [row]);
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const data = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter), text = (name: string) => String(data.get(name) || '').trim();
    const status = text('status') as NoticeStatus; setProblem('');
    if (to === 'farmer' && !row && !farm) { setProblem('Choose the farmer first.'); return; }
    setBusy(true); let sent: Awaited<ReturnType<typeof addNoticeFile>> | null = null;
    try {
      if (file && to !== 'farmer') sent = await addNoticeFile(file);
      const attachment = sent || (keepFile && row ? { attachment_path: row.attachment_path, attachment_name: row.attachment_name } : { attachment_path: null, attachment_name: null });
      const notice = { kind, title: text('title'), body: text('body'), barangay: to === 'barangay' ? text('barangay') : null, source: text('source'), valid_until: text('until') || null, event_on: text('event') || null, status, ...attachment };
      if (row) { await changeNotice(row.id, notice); if (row.attachment_path !== attachment.attachment_path) await dropNoticeFile(row.attachment_path); }
      else await addNotice({ ...notice, parcel_id: to === 'farmer' ? farm!.tagNumber : null });
      onSaved(status === 'Published' ? 'Published. Farmers can read it now.' : status === 'Archived' ? 'Saved. It is still archived.' : 'Saved as a draft. Farmers do not see it yet.');
    } catch (reason) { if (sent) await dropNoticeFile(sent.attachment_path); setProblem((reason as Error).message); } finally { setBusy(false); }
  };
  const live = row?.status || 'Draft';
  return <OfficeDialog title={row ? 'Edit the notice' : 'Write a notice'} onClose={onClose}><form onSubmit={save} aria-label="Notice" className="space-y-4 text-sm">
    <div className="grid gap-4 sm:grid-cols-2"><label className="block font-semibold">About<select value={kind} onChange={(event) => setKind(event.target.value)} className={field}>{[...new Set([...NOTICE_KINDS, kind])].map((name) => <option key={name}>{name}</option>)}</select></label>
      {row?.parcel_id ? <p><span className="block font-semibold">Who should see it?</span>One farmer. This cannot be changed.</p> : <label className="block font-semibold">Who should see it?<select value={to} onChange={(event) => setTo(event.target.value)} className={field}>{isAdmin && <option value="all">Every farmer</option>}<option value="barangay">One barangay</option>{!row && cards && <option value="farmer">One farmer</option>}</select></label>}</div>
    {to === 'barangay' && <label className="block font-semibold">Barangay<select name="barangay" required defaultValue={row?.barangay || ''} className={field}><option value="" disabled>Choose</option>{barangays.map((name) => <option key={name}>{name}</option>)}</select></label>}
    {to === 'farmer' && !row && <><FarmerPicker parcels={own} value={farm} onChange={setFarm} /><p className="text-gov-muted">Only this farmer reads it, after signing in with their access code.</p></>}
    <label className="block font-semibold">Title<input name="title" required minLength={3} maxLength={120} defaultValue={row?.title} className={field} /></label>
    <label className="block font-semibold">Message<textarea name="body" required rows={4} maxLength={1500} defaultValue={row?.body} className={field} /></label>
    <div className="grid gap-4 sm:grid-cols-2"><label className="block font-semibold">Date of the activity (optional)<input name="event" type="date" defaultValue={row?.event_on || ''} className={field} /></label>
      <label className="block font-semibold">Good until (optional)<input name="until" type="date" min={row ? undefined : manilaToday()} defaultValue={row?.valid_until || ''} className={field} /></label></div>
    <label className="block font-semibold">{official ? 'Where is this from? (required)' : 'Where is this from? (optional)'}<input name="source" required={official} maxLength={200} defaultValue={row?.source} placeholder={official ? 'PAGASA bulletin number and time' : ''} className={field} /></label>
    {official && <p>Copy storm and flood warnings only from <a className="font-semibold text-gov-green underline" href="https://www.pagasa.dost.gov.ph" target="_blank" rel="noreferrer">PAGASA</a> or the MDRRMO. This system does not receive PAGASA bulletins by itself.</p>}
    {to !== 'farmer' && (keepFile && row ? <p className="flex flex-wrap items-center gap-3"><span><strong>File:</strong> {row.attachment_name}</span><button type="button" className="min-h-11 cursor-pointer font-semibold text-gov-green underline" onClick={() => setKeepFile(false)}>Remove the file</button></p> :
      <label className="block font-semibold">{photosOnly ? 'Photo' : 'File'} (optional)<input type="file" accept={photosOnly ? 'image/jpeg,image/png,image/webp' : NOTICE_FILE_TYPES} className="mt-1 block w-full font-normal" onChange={(event) => { const chosen = event.target.files?.[0] || null, wrong = chosen ? noticeFileProblem(chosen) : ''; setProblem(wrong); setFile(wrong ? null : chosen); if (wrong) event.target.value = ''; }} /><span className="mt-1 block font-normal text-gov-muted">{photosOnly ? 'JPG, PNG or WebP' : 'PDF or photo'}, up to 5 MB. Everyone can open it, so do not add personal papers.</span></label>)}
    <p className="text-gov-muted">{to === 'farmer' ? '' : 'Anyone can read a published notice. '}This does not send a text. To text farmers, open Messages.</p>
    {problem && <p role="alert" className="font-semibold text-red-800">{problem}</p>}
    <div className="flex flex-wrap justify-end gap-2"><button type="button" className="gov-btn gov-btn-secondary min-h-11" onClick={onClose}>Cancel</button>
      {live === 'Published' ? <button name="status" value="Published" className="gov-btn gov-btn-primary min-h-11" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button> : <>
        <button name="status" value={live} className="gov-btn gov-btn-secondary min-h-11" disabled={busy}>{live === 'Archived' ? 'Save, keep archived' : 'Save as a draft'}</button><button name="status" value="Published" className="gov-btn gov-btn-primary min-h-11" disabled={busy}>{busy ? 'Saving…' : 'Publish'}</button></>}</div></form></OfficeDialog>;
}

function Guides({ isAdmin }: { isAdmin: boolean }) {
  const [rows, setRows] = useState<Guide[] | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [topic, setTopic] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<Partial<Guide> | null>(null);
  const [deleting, setDeleting] = useState<Guide | null>(null);
  const { behind, publish } = usePublish(isAdmin);
  const load = useCallback(async () => {
    setError('');
    try { setRows(await withTimeout(loadGuides(), 20000, 'The guides are taking too long to load. Check the internet.')); } catch (reason) { setError((reason as Error).message); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const run = async (work: () => Promise<void>, done: string) => {
    setBusy(true); setError(''); setMessage('');
    try { await work(); setEditing(null); setDeleting(null); await load(); await publish(); setMessage(done); } catch (reason) { setError((reason as Error).message); } finally { setBusy(false); }
  };
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const data = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter), text = (name: string) => String(data.get(name) || '').trim(), published = text('published') === 'yes';
    void run(() => saveGuide(editing?.id, { topic: text('topic'), title: text('title'), body: text('body'), source: text('source'), published }), published ? 'Published. Everyone can read this guide now.' : 'Saved as a draft. Farmers do not see it yet.');
  };
  if (!rows) return error ? <section aria-label="Farming guides"><Failed text={error} again={() => void load()} /></section> : <p role="status" className="text-sm">Loading…</p>;
  const topics = GUIDE_TOPICS.filter((name) => rows.some((guide) => guide.topic === name) && (!topic || topic === name));
  const open = Boolean(editing || deleting);
  return <><Done text={message} />{behind && !busy && <Behind busy={busy} onClick={() => void run(async () => {}, 'The farmer page is up to date.')} />}<section aria-label="Farming guides" className="rounded-lg border border-gov-line bg-white text-sm">
    <div className="flex flex-wrap items-end gap-3 border-b border-gov-line p-4"><label className="font-semibold">Category<select value={topic} onChange={(event) => setTopic(event.target.value)} className={field}><option value="">All ({rows.length})</option>{GUIDE_TOPICS.map((name) => <option key={name} value={name}>{name} ({rows.filter((guide) => guide.topic === name).length})</option>)}</select></label>
      {isAdmin && <button type="button" className="gov-btn gov-btn-primary min-h-11 sm:ml-auto" onClick={() => { setError(''); setMessage(''); setEditing({}); }}>Add a guide</button>}</div>
    {error && !open && <p role="alert" className="p-4 font-semibold text-red-800">{error}</p>}
    {!topics.length ? <p className="p-4">{rows.length ? 'No guide in this category yet.' : isAdmin ? 'No guide yet. Press “Add a guide” to write the first one.' : 'No guide yet.'}</p> : topics.map((name) => <div key={name} className="border-b border-gov-line p-4 last:border-b-0"><h2 className="text-base font-bold">{name}</h2><ul className="divide-y divide-gov-line">{rows.filter((guide) => guide.topic === name).map((guide) => <li key={guide.id} className="flex flex-col gap-3 py-3 lg:flex-row lg:items-start lg:justify-between"><div className="min-w-0 max-w-3xl">
      <h3 className="flex flex-wrap items-center gap-2 font-bold">{guide.title} <Mark text={guide.published ? 'Published' : 'Draft'} /></h3><p className="mt-1 line-clamp-2">{guide.body}</p><p className="mt-1 text-gov-muted">Source: {guide.source}</p></div>
      {isAdmin && <div className="flex shrink-0 flex-wrap gap-2"><button type="button" className="gov-btn gov-btn-secondary" disabled={busy} onClick={() => { setError(''); setMessage(''); setEditing(guide); }}>Edit</button>
        <button type="button" className={`gov-btn ${guide.published ? 'gov-btn-secondary' : 'gov-btn-primary'}`} disabled={busy} onClick={() => void run(() => saveGuide(guide.id, { published: !guide.published }), guide.published ? 'Unpublished. Farmers no longer see this guide.' : 'Published. Everyone can read this guide now.')}>{guide.published ? 'Unpublish' : 'Publish'}</button>
        <button type="button" className="gov-btn gov-btn-secondary" disabled={busy} onClick={() => { setError(''); setMessage(''); setDeleting(guide); }}>Delete</button></div>}</li>)}</ul></div>)}</section>
    {deleting && <OfficeDialog title="Delete this guide?" onClose={() => setDeleting(null)}><div className="space-y-4 text-sm"><p><strong>{deleting.title}</strong></p><p>It will be gone for good. To only hide it from farmers, unpublish it instead.</p>{error && <p role="alert" className="text-red-800">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2"><button type="button" className="gov-btn gov-btn-secondary" onClick={() => setDeleting(null)}>Keep it</button><button type="button" className="gov-btn gov-btn-danger" disabled={busy} onClick={() => void run(() => deleteGuide(deleting.id), 'The guide was deleted.')}>Yes, delete it</button></div></div></OfficeDialog>}
    {editing && <OfficeDialog title={editing.id ? 'Edit the guide' : 'Add a guide'} onClose={() => setEditing(null)}><form onSubmit={save} aria-label="Guide form" className="space-y-4 text-sm">
      <label className="block font-semibold">Category<select name="topic" defaultValue={editing.topic || GUIDE_TOPICS[0]} className={field}>{GUIDE_TOPICS.map((name) => <option key={name}>{name}</option>)}</select></label>
      <label className="block font-semibold">Title<input name="title" required minLength={3} maxLength={140} defaultValue={editing.title} className={field} /></label>
      <label className="block font-semibold">Guide<textarea name="body" required minLength={10} maxLength={6000} rows={8} defaultValue={editing.body} className={field} /></label>
      <label className="block font-semibold">Source<input name="source" required minLength={3} maxLength={200} defaultValue={editing.source} placeholder="For example PhilRice, DA or MAO Silago" className={field} /></label>
      <p className="text-gov-muted">Write only advice the MAO has checked. Everyone can read a published guide.</p>
      {error && <p role="alert" className="font-semibold text-red-800">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2"><button type="button" className="gov-btn gov-btn-secondary min-h-11" onClick={() => setEditing(null)}>Cancel</button>
        {editing.published ? <button name="published" value="yes" className="gov-btn gov-btn-primary min-h-11" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button> : <><button name="published" value="no" className="gov-btn gov-btn-secondary min-h-11" disabled={busy}>Save as a draft</button><button name="published" value="yes" className="gov-btn gov-btn-primary min-h-11" disabled={busy}>{busy ? 'Saving…' : 'Publish'}</button></>}</div></form></OfficeDialog>}</>;
}
