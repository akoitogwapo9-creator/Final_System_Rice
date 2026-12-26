import { useState } from 'react';
import type { Allocated } from '../data/allocation';
import { farmerKey } from '../data/officeRegistry';
import { decideList, useListApproval } from '../utils/fieldService';
import { OFFICE_INPUT_CLASS } from './OfficeFormPrimitives';

const when = (time: string) => new Date(time).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' });
/** The MAO approves or returns the recommended farmers. The decision is signed and kept. */
export function ListApproval({ program, rows, required }: { program: string; rows: Allocated[]; required: boolean }) {
  const { approval, loaded, failed, reload } = useListApproval(program);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async (decision: 'Approved' | 'Returned') => {
    if (decision === 'Returned' && note.trim().length < 10) { setError('Write what should be corrected, at least 10 letters.'); return; }
    setBusy(true); setError('');
    try { await decideList(program, decision, note.trim(), rows.map((row) => ({ key: farmerKey(row.parcel), name: row.parcel.raiserName, barangay: row.parcel.barangay, amount: row.amount }))); setNote(''); await reload(); }
    catch (reason) { setError((reason as Error).message); } finally { setBusy(false); }
  };
  const now = new Set(rows.map((row) => farmerKey(row.parcel))), signed = new Set((approval?.farmers || []).map((line) => line.key)), fresh = [...now].filter((key) => !signed.has(key)).length;
  return <section aria-label="Approval of the list" className="space-y-3 rounded-lg border border-gov-line bg-white p-4 text-sm sm:p-5">
    <h2 className="text-lg font-bold">Approval of the list</h2>
    <p role="status">{!loaded ? 'Loading the last decision…' : failed || (approval ? <><strong>{approval.decision === 'Approved' ? `Approved, ${approval.total} ${approval.total === 1 ? 'farmer' : 'farmers'}.` : 'Returned for correction.'}</strong> {approval.decided_by}, {when(approval.decided_at)}.{approval.note && ' ' + approval.note}{approval.decision === 'Approved' && fresh > 0 && ` ${fresh} recommended now ${fresh === 1 ? 'is' : 'are'} not in the approved list.`}</> : 'No one has approved this list yet.')}</p>
    <p className="text-gov-muted">{required ? 'Nothing can be given until the list is approved, and only to the farmers in it.' : 'Approval is recorded but not required. To require it, tick it in Change the rules.'}</p>
    {!failed && <><label className="block font-semibold">Note<input value={note} maxLength={1000} onChange={(event) => setNote(event.target.value)} placeholder="Needed when you return the list" className={`${OFFICE_INPUT_CLASS} mt-1 !text-sm`} /></label>
      <div className="flex flex-wrap gap-2"><button type="button" className="gov-btn gov-btn-primary" disabled={busy || !loaded || !rows.length} onClick={() => void save('Approved')}>Approve these {rows.length} {rows.length === 1 ? 'farmer' : 'farmers'}</button>
        <button type="button" className="gov-btn gov-btn-secondary" disabled={busy || !loaded || !rows.length} onClick={() => void save('Returned')}>Return for correction</button></div></>}
    {error && <p role="alert" className="text-red-800">{error}</p>}</section>;
}
