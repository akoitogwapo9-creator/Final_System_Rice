import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useApp } from '../context/AppContext';
import { farmerAid, matchesWords, PRIORITY_RULES, rankBeneficiaries } from '../data/aidPriority';
import type { AidRecord, AidStatus } from '../data/aidPriority';
import { loadDistribution, printOfficeDocument } from '../utils/officeDistribution';
import type { DistributionEntry, StockItem } from '../utils/officeDistribution';
import type { FarmParcel, GovernmentSubsidyProgram } from '../types';
import { OfficePanel, OFFICE_INPUT_CLASS } from './OfficeFormPrimitives';
import { amountNeeded } from '../data/aidSummary';
import { saveCsv } from '../utils/download';
import { supabaseClient } from '../utils/supabaseClient';

const tone: Record<AidStatus, string> = {
  Suggested: 'bg-emerald-800 text-white', Waiting: 'bg-slate-100 text-slate-800',
  'Check first': 'bg-amber-100 text-amber-950', Received: 'bg-sky-50 text-sky-900'
};

const saved = (id: string) => { try { return localStorage.getItem('silago_slots_' + id) || '100'; } catch { return '100'; } };

export function AidPriority({ program, picker, parcels, aid, ledgerError, onRelease, onHistory }: {
  program: GovernmentSubsidyProgram;
  picker: ReactNode;
  parcels: FarmParcel[];
  aid: AidRecord[];
  ledgerError: boolean;
  onRelease: (program: string, parcel: string) => void;
  onHistory: (parcel: FarmParcel) => void;
}) {
  const [slots, setSlots] = useState(() => saved(program.id));
  useEffect(() => { try { localStorage.setItem('silago_slots_' + program.id, slots); } catch {} }, [program.id, slots]);
  // The list stays closed until someone clicks Prioritize, here or beside a program.
  const [open, setOpen] = useState(() => { try { return sessionStorage.getItem('silago_prioritize') === program.id; } catch { return false; } });
  useEffect(() => { try { sessionStorage.removeItem('silago_prioritize'); } catch {} }, []);
  const [share, setShare] = useState(false);
  const [status, setStatus] = useState<AidStatus | ''>('Suggested');
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [barangay, setBarangay] = useState('');
  const [stock, setStock] = useState<StockItem[] | null>(null);
  useEffect(() => {
    let active = true;
    void supabaseClient.from('registry_stock').select('*').then(({ data }) => { if (active && data) setStock(data); });
    return () => { active = false; };
  }, []);
  const rows = useMemo(() => rankBeneficiaries({ parcels, program, aid, slots: Number(slots), shareByBarangay: share }),
    [parcels, program, aid, slots, share]);
  const count = (value: AidStatus) => rows.filter((row) => row.status === value).length;
  const visible = rows.map((row, index) => ({ ...row, rank: index + 1 })).filter((row) => (!status || row.status === status) && (!barangay || row.parcel.barangay === barangay) &&
    matchesWords(`${row.parcel.raiserName} ${row.parcel.barangay} ${row.parcel.swineNameOrId}`, query));

  const suggestedRows = rows.filter((row) => row.status === 'Suggested');
  const need = amountNeeded(program.defaultQuantity, suggestedRows);
  const kind = program.category === 'Fertilizer' ? 'Fertilizer' : program.category === 'Seedlings / Seeds' ? 'Seed' : '';
  const onHand = need && kind && stock ? stock.filter((item) => item.category === kind && item.unit === need.unit).reduce((sum, item) => sum + Math.max(0, Number(item.quantity)), 0) : null;
  const units = (value: number) => `${value.toLocaleString('en-PH', { maximumFractionDigits: 2 })} ${need?.unit === 'bag' || need?.unit === 'pack' ? (value === 1 ? need.unit : need.unit + 's') : need?.unit}`;
  const byBarangay = [...rows.reduce((map, row) => {
    const entry = map.get(row.parcel.barangay) || { name: row.parcel.barangay, farmers: 0, first: 0, received: 0 };
    entry.farmers++; if (row.status === 'Suggested') entry.first++; if (row.status === 'Received') entry.received++;
    return map.set(entry.name, entry);
  }, new Map<string, { name: string; farmers: number; first: number; received: number }>()).values()].sort((a, b) => a.name.localeCompare(b.name));
  const exportList = () => saveCsv('silago-priority-list', [['Rank', 'Farmer', 'Barangay', 'Farm area (ha)', 'Status', 'Points', 'Basis', 'Check first'],
    ...visible.map((row) => [row.rank, row.parcel.raiserName, row.parcel.barangay, row.areaHa.toFixed(2), views.find(([value]) => value === row.status)?.[1], row.score, row.reasons.join('; '), row.hold])]);

  if (ledgerError) return <OfficePanel title="Who to prioritize">{picker}<p role="alert" className="mt-4 text-sm text-red-800">Past releases could not be loaded, so the list would be wrong. Check the connection and open this page again.</p></OfficePanel>;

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

  const views: [AidStatus | '', string, string][] = [
    ['Suggested', 'Give first', 'These farmers fit within the number you can serve, in order of need.'],
    ['Waiting', 'Next in line', 'Serve these farmers if more stock arrives.'],
    ['Check first', 'Check first', 'Received the same assistance lately, or shares land with another farmer. Check before giving.'],
    ['Received', 'Already received', 'Already served by this program. Do not give again.'],
    ['', 'Everyone', 'All farmers covered by this program.']
  ];

  return <div className="space-y-6">
    {program.status !== 'Active' && <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">{program.status === 'Completed' ? 'This program is finished. You can review the list, but no one can receive from it.' : 'This program is not open yet. You can prepare the list now. Open it in Assistance Programs when giving starts.'}</p>}
    {program.status === 'Active' && program.category === 'Cash / Voucher' && <p role="status" className="rounded-lg border border-gov-line bg-white p-4 text-sm">Record cash releases in Assistance Programs. Give Seed & Fertilizer is for items from the stock.</p>}
    <OfficePanel title="What are you giving, and to how many?">
      <div className="grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">{picker}
        <label className="block text-sm font-semibold">How many farmers can be served?
          <input type="number" min="0" step="1" inputMode="numeric" value={slots} onChange={(event) => setSlots(event.target.value)} className={`${OFFICE_INPUT_CLASS} mt-1 block !py-2.5 !text-base`} /></label></div>
      <label className="mt-4 flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={share} onChange={(event) => setShare(event.target.checked)} /> Divide the slots among barangays, based on how many farmers each one has</label>
      {!open && <button type="button" className="gov-btn gov-btn-primary mt-4 min-h-11 text-base" onClick={() => setOpen(true)}>Prioritize</button>}
      {open && need && suggestedRows.length > 0 && <p className={`mt-4 rounded-md p-3 text-sm ${onHand !== null && onHand < need.amount ? 'bg-red-50 text-red-950' : 'bg-gov-green-soft'}`}>
        <strong>These {suggestedRows.length} farmers need {units(need.amount)}.</strong>{onHand !== null && (onHand >= need.amount ? ` ${units(onHand)} in stock, which is enough.` : ` Only ${units(onHand)} in stock, short by ${units(need.amount - onHand)}. Lower the number of farmers or add a delivery first.`)}
        {need.unknown > 0 && ` ${need.unknown} have no farm size, so the real need is higher.`}</p>}
      {open && <details className="mt-4 text-sm"><summary className="cursor-pointer font-semibold text-gov-green">How many in each barangay?</summary>
        <div className="mt-2 overflow-x-auto"><table className="w-full min-w-[420px] text-left"><thead><tr>{['Barangay', 'Farmers', 'Give first', 'Already received'].map((name) => <th key={name} scope="col" className="p-2">{name}</th>)}</tr></thead>
          <tbody>{byBarangay.map((row) => <tr key={row.name} className="border-t border-gov-line"><th scope="row" className="p-2 font-semibold">{row.name}</th><td className="p-2 tabular-nums">{row.farmers}</td><td className="p-2 tabular-nums">{row.first}</td><td className="p-2 tabular-nums">{row.received}</td></tr>)}</tbody></table></div></details>}
    </OfficePanel>
    {open && <OfficePanel title="Farmers in order of need" subtitle="A suggestion only. The MAO makes the final decision." noPadding
    rightContent={<><button type="button" className="gov-btn gov-btn-secondary" disabled={!visible.length} onClick={exportList}>Export CSV</button><button type="button" className="gov-btn gov-btn-secondary" disabled={!count('Suggested')} onClick={print}>Print the list for approval</button></>}>
    <div className="space-y-4 border-b border-gov-line p-4">
      {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by status">
        {views.map(([value, label]) =>
          <button key={label} type="button" aria-pressed={status === value} onClick={() => setStatus(value)}
            className={`gov-btn ${status === value ? 'gov-btn-primary' : 'gov-btn-secondary'}`}>{label} {value ? count(value) : rows.length}</button>)}
      </div>
      <p className="text-sm">{views.find(([value]) => value === status)?.[2]}</p>
      <div className="grid max-w-2xl gap-3 sm:grid-cols-2"><label className="block text-sm font-semibold">Find a farmer
        <input type="search" value={query} onChange={(event) => { setQuery(event.target.value); if (event.target.value) setStatus(''); }} className={`${OFFICE_INPUT_CLASS} mt-1 !text-sm`} /></label>
        <label className="block text-sm font-semibold">Barangay<select value={barangay} onChange={(event) => setBarangay(event.target.value)} className={`${OFFICE_INPUT_CLASS} mt-1 !text-sm`}><option value="">All barangays</option>{byBarangay.map((row) => <option key={row.name}>{row.name}</option>)}</select></label></div>
      <details className="text-sm"><summary className="cursor-pointer font-semibold text-gov-green">How is the order decided?</summary>
        <div className="mt-2 overflow-x-auto"><table className="w-full min-w-[520px] text-left">
          <thead><tr>{['Rule', 'Up to', 'Points given'].map((label) => <th key={label} scope="col" className="p-2">{label}</th>)}</tr></thead>
          <tbody>{PRIORITY_RULES.map(([rule, points, basis]) => <tr key={rule} className="border-t border-gov-line"><td className="p-2 font-semibold">{rule}</td><td className="p-2 tabular-nums">{points}</td><td className="p-2">{basis}</td></tr>)}</tbody>
        </table></div>
        <p className="mt-2 max-w-[75ch]">Every farmer is scored with the same rules. Name, sex, age and barangay do not add points. Equal scores are settled by who waited longer, then by a draw that stays the same for this program. Farmers served in the last 6 months, and a second farmer on the same land, need a check first.</p>
      </details>
    </div>
    {!visible.length ? <p className="p-4 text-sm">No farmer matches this view.</p> : <div className="max-h-[70vh] overflow-auto"><table className="w-full text-left text-sm sm:min-w-[640px]">
      <thead className="sticky top-0 bg-slate-100"><tr>{['No.', 'Farmer', 'Why', 'Points', ''].map((label, index) => <th key={index} scope="col" className={`p-3 ${index === 2 || index === 3 ? 'hidden sm:table-cell' : ''}`}>{label || <span className="sr-only">Action</span>}</th>)}</tr></thead>
      <tbody>{visible.map((row) => <tr key={row.key} className="border-t border-gov-line align-top">
        <td className="p-3 tabular-nums">{row.rank}</td>
        <td className="p-3"><button type="button" title="See what this farmer received" className="cursor-pointer text-left font-bold text-gov-green underline" onClick={() => onHistory(row.parcel)}>{row.parcel.raiserName}</button><span className="block text-gov-muted">{row.parcel.barangay}, {row.parcels.length} {row.parcels.length === 1 ? 'lot' : 'lots'}</span><span className="mt-1 block sm:hidden">{row.hold || row.reasons[0]}</span>{!status && <span className={`mt-1 inline-block rounded px-2 py-1 font-semibold ${tone[row.status]}`}>{views.find(([value]) => value === row.status)?.[1]}</span>}</td>
        <td className="hidden max-w-md p-3 sm:table-cell">{row.reasons.join('. ')}.{row.hold && <strong className="mt-1 block text-amber-900">{row.hold}</strong>}{row.needsVerification && row.status !== 'Received' && <span className="mt-1 block text-amber-900">Registration still needs MAO verification.</span>}</td>
        <td className="hidden p-3 text-lg font-bold tabular-nums sm:table-cell">{row.score}</td>
        <td className="p-3 text-right">{row.status !== 'Received' && program.category !== 'Cash / Voucher' && program.status === 'Active' &&
          <button type="button" className={`gov-btn whitespace-nowrap ${row.status === 'Suggested' ? 'gov-btn-primary' : 'gov-btn-secondary'}`} onClick={() => onRelease(program.id, row.parcel.tagNumber)}>{row.status === 'Check first' ? 'Check and give' : 'Give now'}</button>}</td>
      </tr>)}</tbody></table></div>}
  </OfficePanel>}</div>;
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
