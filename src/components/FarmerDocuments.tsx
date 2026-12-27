import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { addDocument, deleteDocument, DOCUMENT_KINDS, DOCUMENT_TYPES, documentLink, loadDocuments } from '../utils/documents';
import type { FarmerDocument } from '../utils/documents';
import { OFFICE_INPUT_CLASS } from './OfficeFormPrimitives';

/** Private files of one farmer. Staff of the barangay can add and open them. Only the Central Admin can delete. */
export function FarmerDocuments({ parcel, farms, isAdmin }: { parcel: string; farms: string[]; isAdmin: boolean }) {
  const [rows, setRows] = useState<FarmerDocument[] | null>(null), [message, setMessage] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false), [asking, setAsking] = useState(''), [none, setNone] = useState(false);
  const list = farms.join('|');
  const load = useCallback(() => loadDocuments(list.split('|')), [list]);
  useEffect(() => { let active = true; setRows(null); setError(''); load().then((data) => { if (active) { setRows(data); setNone(!data); } }).catch((reason) => { if (active) setError(reason.message); }); return () => { active = false; }; }, [load]);
  const work = async (task: () => Promise<void>, done: string) => { setBusy(true); setError(''); setMessage(''); try { await task(); setMessage(done); } catch (reason) { setError((reason as Error).message); } finally { setBusy(false); } };
  const add = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const form = event.currentTarget, data = new FormData(form), file = data.get('file') as File;
    if (!file?.size) { setError('Choose a file first.'); return; }
    void work(async () => { await addDocument(parcel, String(data.get('kind')), file); form.reset(); setRows(await load()); }, 'Document saved.');
  };
  const open = (row: FarmerDocument) => {
    const tab = window.open('', '_blank'); if (tab) tab.opener = null; // opened on the click, so the browser does not block it
    void work(async () => { try { const link = await documentLink(row.path); if (tab) tab.location.href = link; else window.location.assign(link); } catch (reason) { tab?.close(); throw reason; } }, '');
  };
  if (none) return null;
  return <section aria-label="Documents of this farmer" className="border-t border-gov-line px-4 py-4 text-sm sm:px-5"><h4 className="font-semibold">Documents</h4><p className="mt-1 text-gov-muted">ID, land papers and other proof. Only the office and staff of this barangay can open them.</p>
    {rows && (!rows.length ? <p className="mt-2">No document yet.</p> : <ul className="mt-2 divide-y divide-gov-line">{rows.map((row) => <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><span className="min-w-0 break-words"><strong>{row.kind}</strong><span className="block break-all text-gov-muted">{row.file_name}, {new Date(row.created_at).toLocaleDateString('en-PH', { dateStyle: 'medium' })}, {row.created_name}</span></span>
      <span className="flex gap-2">{asking === row.id ? <><button type="button" className="gov-btn gov-btn-secondary text-red-800" disabled={busy} onClick={() => void work(async () => { await deleteDocument(row); setAsking(''); setRows(await load()); }, 'Document deleted.')}>Delete for good</button><button type="button" className="gov-btn gov-btn-secondary" onClick={() => setAsking('')}>Keep it</button></> :
        <><button type="button" className="gov-btn gov-btn-secondary" disabled={busy} aria-label={`Open ${row.kind}, ${row.file_name}`} onClick={() => open(row)}>Open</button>{isAdmin && <button type="button" className="gov-btn gov-btn-secondary text-red-800" aria-label={`Delete ${row.kind}, ${row.file_name}`} onClick={() => setAsking(row.id)}>Delete</button>}</>}</span></li>)}</ul>)}
    {rows && <form onSubmit={add} className="mt-3 grid gap-3 sm:grid-cols-2"><label className="block font-semibold">Kind of document<select name="kind" className={`${OFFICE_INPUT_CLASS} mt-1`}>{DOCUMENT_KINDS.map((kind) => <option key={kind}>{kind}</option>)}</select></label>
      <label className="block font-semibold">File (PDF or photo, up to 10 MB)<input name="file" type="file" accept={DOCUMENT_TYPES} className="mt-1 block w-full text-sm file:mr-3 file:min-h-10 file:cursor-pointer file:rounded-lg file:border file:border-solid file:border-gov-line file:bg-white file:px-3 file:font-semibold" /></label>
      <div><button className="gov-btn gov-btn-secondary min-h-11" disabled={busy}>{busy ? 'Please wait…' : 'Add document'}</button></div></form>}
    {!rows && !error && <p role="status" className="mt-2">Loading…</p>}{message && <p role="status" className="mt-2 font-semibold text-emerald-800">{message}</p>}{error && <p role="alert" className="mt-2 text-red-800">{error}</p>}</section>;
}
