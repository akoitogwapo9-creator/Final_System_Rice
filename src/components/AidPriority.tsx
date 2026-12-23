import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { farmerAid, PRIORITY_RULES, rankBeneficiaries } from '../data/aidPriority';
import type { AidRecord, AidStatus } from '../data/aidPriority';
import { loadDistribution, printOfficeDocument } from '../utils/officeDistribution';
import type { DistributionEntry } from '../utils/officeDistribution';
import type { FarmParcel, GovernmentSubsidyProgram } from '../types';
import { OfficePanel, OFFICE_INPUT_CLASS } from './OfficeFormPrimitives';

const tone: Record<AidStatus, string> = {
  Suggested: 'bg-emerald-800 text-white', Waiting: 'bg-slate-100 text-slate-800',
  'Check first': 'bg-amber-100 text-amber-950', Received: 'bg-sky-50 text-sky-900'
};

export function AidPriority({ program, parcels, aid, ledgerError, onRelease }: {
  program: GovernmentSubsidyProgram;
  parcels: FarmParcel[];
  aid: AidRecord[];
  ledgerError: boolean;
  onRelease: (program: string, parcel: string) => void;
}) {
  const [slots, setSlots] = useState('100');
  const [share, setShare] = useState(false);
  const [status, setStatus] = useState<AidStatus | ''>('');
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const rows = useMemo(() => rankBeneficiaries({ parcels, program, aid, slots: Number(slots), shareByBarangay: share }),
    [parcels, program, aid, slots, share]);
  const count = (value: AidStatus) => rows.filter((row) => row.status === value).length;
  const text = query.trim().toLowerCase();
  const visible = rows.map((row, index) => ({ ...row, rank: index + 1 })).filter((row) => (!status || row.status === status) &&
    (!text || `${row.parcel.raiserName} ${row.parcel.barangay} ${row.parcel.swineNameOrId}`.toLowerCase().includes(text)));

  if (ledgerError) return <OfficePanel title="Who to prioritize"><p role="alert" className="text-sm text-red-800">The release ledger could not be loaded, so past assistance is incomplete. Check the connection and open this page again.</p></OfficePanel>;

  const print = () => {
    try {
      const suggested = rows.filter((row) => row.status === 'Suggested');
      printOfficeDocument({
        title: 'Proposed Beneficiary List for MAO Review',
        sections: [
          { title: `${program.title}, ${program.season}`, rows: [['Rank', 'Farmer', 'Barangay', 'Points', 'Basis'],
            ...suggested.map((row, index) => [index + 1, row.parcel.raiserName, row.parcel.barangay, row.score, row.reasons.join('; ') + (row.needsVerification ? '; Verify registration first' : '')])] },
          { title: 'Scoring rules', rows: [['Rule', 'Maximum points', 'Basis'], ...PRIORITY_RULES.map((rule) => [...rule])] }
        ],
        signatories: ['Prepared by', 'Verified by', 'Approved by the Municipal Agriculturist']
      });
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'The list could not be printed.'); }
  };

  return <OfficePanel title="Who to prioritize" subtitle={`Suggested order for ${program.title}. The MAO makes the final decision.`} noPadding
    rightContent={<button type="button" className="gov-btn gov-btn-secondary" disabled={!count('Suggested')} onClick={print}>Print proposed list</button>}>
    <div className="space-y-4 border-b border-gov-line p-4">
      {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
      <div className="flex flex-wrap items-end gap-4 text-sm">
        <label className="block font-semibold">Farmers who can be served
          <input type="number" min="0" step="1" value={slots} onChange={(event) => setSlots(event.target.value)} className={`${OFFICE_INPUT_CLASS} mt-1 block max-w-40`} /></label>
        <label className="font-semibold">Find a farmer
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} className={`${OFFICE_INPUT_CLASS} mt-1`} /></label>
        <label className="flex items-center gap-2 pb-2"><input type="checkbox" checked={share} onChange={(event) => setShare(event.target.checked)} /> Share slots across barangays by number of farmers</label>
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by status">
        {([['', `All ${rows.length}`], ['Suggested', `Suggested ${count('Suggested')}`], ['Waiting', `Waiting ${count('Waiting')}`],
          ['Check first', `Check first ${count('Check first')}`], ['Received', `Received ${count('Received')}`]] as [AidStatus | '', string][]).map(([value, label]) =>
          <button key={label.split(' ')[0]} type="button" aria-pressed={status === value} onClick={() => setStatus(value)}
            className={`gov-btn ${status === value ? 'gov-btn-primary' : 'gov-btn-secondary'}`}>{label}</button>)}
      </div>
      <details className="text-sm"><summary className="cursor-pointer font-semibold text-gov-green">How the points work</summary>
        <div className="mt-2 overflow-x-auto"><table className="w-full min-w-[520px] text-left">
          <thead><tr>{['Rule', 'Up to', 'Points given'].map((label) => <th key={label} scope="col" className="p-2">{label}</th>)}</tr></thead>
          <tbody>{PRIORITY_RULES.map(([rule, points, basis]) => <tr key={rule} className="border-t border-gov-line"><td className="p-2 font-semibold">{rule}</td><td className="p-2 tabular-nums">{points}</td><td className="p-2">{basis}</td></tr>)}</tbody>
        </table></div>
        <p className="mt-2 max-w-[75ch]">Every farmer is scored with the same rules. Name, sex, age and barangay do not add points. Equal scores are settled by who waited longer, then by a draw that stays the same for this program. Farmers served in the last 6 months, and a second farmer on the same land, need a check first.</p>
      </details>
    </div>
    {!visible.length ? <p className="p-4 text-sm">No farmer matches this view.</p> : <div className="max-h-[70vh] overflow-auto"><table className="w-full min-w-[760px] text-left text-sm">
      <thead className="sticky top-0"><tr>{['Rank', 'Farmer', 'Points', 'Why', 'Status', ''].map((label, index) => <th key={index} scope="col" className="p-3">{label || <span className="sr-only">Action</span>}</th>)}</tr></thead>
      <tbody>{visible.map((row) => <tr key={row.key} className="border-t border-gov-line align-top">
        <td className="p-3 tabular-nums">{row.rank}</td>
        <td className="p-3"><strong>{row.parcel.raiserName}</strong><span className="block text-gov-muted">{row.parcel.barangay}, {row.parcels.length} {row.parcels.length === 1 ? 'lot' : 'lots'}</span></td>
        <td className="p-3 text-lg font-bold tabular-nums">{row.score}</td>
        <td className="max-w-md p-3">{row.reasons.join('. ')}.{row.hold && <strong className="mt-1 block text-amber-900">{row.hold}</strong>}{row.needsVerification && row.status !== 'Received' && <span className="mt-1 block text-amber-900">Registration still needs MAO verification.</span>}</td>
        <td className="p-3"><span className={`inline-block whitespace-nowrap rounded px-2 py-1 font-semibold ${tone[row.status]}`}>{row.status}</span></td>
        <td className="p-3 text-right">{row.status !== 'Received' && program.category !== 'Cash / Voucher' && program.status === 'Active' &&
          <button type="button" className="gov-btn gov-btn-secondary" onClick={() => onRelease(program.id, row.parcel.tagNumber)}>Review release</button>}</td>
      </tr>)}</tbody></table></div>}
  </OfficePanel>;
}

/** Past assistance for one farmer. Older manual records are visible to the Central Admin only. */
export function AidHistory({ parcel }: { parcel: FarmParcel }) {
  const { parcels, subsidyHistory, subsidyClaims, subsidyPrograms, currentUser } = useApp();
  const [releases, setReleases] = useState<DistributionEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    loadDistribution(true).then((entries) => { if (active) setReleases(entries); }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, []);
  const isAdmin = currentUser?.role === 'Central Admin';
  const entries = farmerAid(parcel, parcels, { releases: releases || [], history: isAdmin ? subsidyHistory : [], claims: isAdmin ? subsidyClaims : [] });
  return <section className="border-t border-gov-line px-4 py-4 text-sm sm:px-5" aria-label="Assistance received">
    <h4 className="font-semibold">Seedlings and fertilizer received</h4>
    {failed ? <p role="alert" className="mt-1 text-red-800">The release ledger could not be loaded. Check the connection before releasing anything.</p> :
      !releases ? <p role="status" className="mt-1">Loading past assistance…</p> :
      !entries.length ? <p className="mt-1 text-gov-muted">No assistance is recorded for this farmer{isAdmin ? '' : ' in the release ledger'}.</p> :
      <ul className="mt-2 divide-y divide-gov-line">{entries.map((entry) => <li key={entry.id} className="flex flex-wrap justify-between gap-x-4 py-2">
        <span><strong>{entry.item}</strong>{entry.quantity && `, ${entry.quantity}`}
          <span className="block text-gov-muted">{subsidyPrograms.find((program) => program.id === entry.programId)?.title || entry.category}</span></span>
        <span className="text-right">{entry.date || 'No date'}{entry.receipt && <span className="block text-gov-muted">Receipt {entry.receipt}</span>}</span>
      </li>)}</ul>}
    {!isAdmin && releases && <p className="mt-2 text-gov-muted">Older manual records are kept by the MAO. Ask the Central Admin if you need them checked.</p>}
  </section>;
}
