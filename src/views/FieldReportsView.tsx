import { useEffect, useMemo, useState } from 'react';
import { dayText } from '../data/aidPriority';
import { useApp } from '../context/AppContext';
import { BARANGAYS, isUserAuthorizedForBarangay } from '../data/barangays';
import { filterReports, isOpen, KIND_NAMES, KINDS, REPORT_HEADS, reportCells, reportTotals, statusName } from '../data/fieldReports';
import type { FieldReport, ReportFilter } from '../data/fieldReports';
import { refreshFarmerCodes } from '../utils/farmerCodes';
import { publishPosts } from '../utils/publicPosts';
import { INBOX_EVENT } from '../utils/farmerInbox';
import { ReportDetails, ReportForm, STATUS_TONE } from '../components/ReportParts';
import { OFFICE_INPUT_CLASS } from '../components/OfficeFormPrimitives';
import { saveCsv } from '../utils/download';
import { useRows } from '../utils/fieldService';
import { printOfficeDocument } from '../utils/officeDistribution';
import { PageHead } from './OfficeViews';
import type { FarmParcel } from '../types';
import { ActionMenu } from '../components/RecordMenus';
import { Download, Printer } from 'lucide-react';

const empty: ReportFilter = { kind: '', status: 'open', barangay: '', from: '', to: '', query: '' };
/** Inspections, pests, floods, losses after harvest and complaints, in one list. */
export function FieldReportsView({ onGive }: { onGive?: (parcel: FarmParcel) => void }) {
  const { parcels, currentUser, lftAccounts, updateLandingPageConfig, flushAdminSettings } = useApp();
  const { rows: all, loaded, kept, error, reload } = useRows<FieldReport>('registry_reports');
  const rows = useMemo(() => all.filter((row) => isUserAuthorizedForBarangay(currentUser, row.barangay)), [all, currentUser]);
  const canWrite = !kept || currentUser?.role === 'Central Admin';
  const [filter, setFilter] = useState(empty);
  const [adding, setAdding] = useState(false);
  /** Shows the new list, and puts the answer on the farmer's own page. */
  const saved = () => {
    void reload();
    if (currentUser?.role === 'Central Admin') void refreshFarmerCodes(parcels).then((changed) => changed ? publishPosts(updateLandingPageConfig, flushAdminSettings) : undefined).catch(() => setNote('Saved. Farmers do not see it yet. Keep this page open with internet for a few minutes.'));
  };
  const [open, setOpen] = useState<FieldReport | null>(null);
  useEffect(() => { const load = () => { void reload(); }; window.addEventListener(INBOX_EVENT, load); return () => window.removeEventListener(INBOX_EVENT, load); }, [reload]);
  const fromFarmers = rows.filter((row) => row.source === 'Farmer' && isOpen(row)).length;
  const [note, setNote] = useState('');
  const [shown, setShown] = useState(30);
  const own = useMemo(() => parcels.filter((parcel) => !parcel.isArchived && isUserAuthorizedForBarangay(currentUser, parcel.barangay)), [parcels, currentUser]);
  const barangays = BARANGAYS.map((item) => item.name).filter((name) => isUserAuthorizedForBarangay(currentUser, name));
  const visible = useMemo(() => filterReports(rows, filter), [rows, filter]);
  const set = (more: Partial<ReportFilter>) => { setFilter({ ...filter, ...more }); setShown(30); };
  const staff = [...new Set([...(lftAccounts || []).map((item) => item.name), ...own.map((parcel) => parcel.focalPerson), ...rows.map((row) => row.assigned_to)].filter(Boolean))].sort();
  const name = filter.farmers ? 'Messages from farmers' : filter.kind ? KINDS[filter.kind].plural : 'All field reports';
  const print = () => { try { printOfficeDocument({ title: filter.kind ? `${KINDS[filter.kind].plural} Report` : 'Field Reports', landscape: true, sections: [
    { title: [filter.barangay || 'All barangays', filter.from && `from ${filter.from}`, filter.to && `until ${filter.to}`].filter(Boolean).join(', '), rows: [['Barangay', 'Reports', 'Confirmed or settled', 'Area confirmed (ha)'], ...reportTotals(visible)] },
    { title: `${visible.length} ${visible.length === 1 ? 'report' : 'reports'}`, rows: [REPORT_HEADS, ...visible.map(reportCells)] }], signatories: ['Prepared by', 'Verified by', 'Municipal Agriculturist'] }); } catch (reason) { setNote((reason as Error).message); } };
  const input = `${OFFICE_INPUT_CLASS} mt-1 !text-sm`;
  return <div className="mx-auto max-w-7xl space-y-6">
    <PageHead title="Field Reports" text="Requests and messages from farmers, and what staff saw in the field. Click one to answer it.">
      {visible.length > 0 && <ActionMenu label="Print and export" className="gov-btn gov-btn-secondary" groups={[{ items: [{ label: 'Export to Excel (CSV)', icon: Download, onSelect: () => saveCsv('silago-field-reports', [REPORT_HEADS, ...visible.map(reportCells)]) }, { label: 'Print or save as PDF', icon: Printer, onSelect: print }] }]}>Print and export</ActionMenu>}
      <button type="button" className="gov-btn gov-btn-primary" disabled={!loaded || !canWrite} onClick={() => { setNote(''); setAdding(true); }}>New report</button></PageHead>
    {loaded && !canWrite && <p className="rounded-lg border border-gov-line bg-white p-4 text-sm">You can read reports here. The administrator records new ones, so tell the office what you saw in the field.</p>}
    {(error || note) && <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">{error || note}</p>}
    <section aria-label="Find reports" className="space-y-4 rounded-lg border border-gov-line bg-white p-4">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Kind of report"><button type="button" aria-pressed={Boolean(filter.farmers)} className={`gov-btn ${filter.farmers ? 'gov-btn-primary' : 'gov-btn-secondary'}`} onClick={() => set({ farmers: true, kind: '' })}>From farmers{fromFarmers > 0 && ` (${fromFarmers} open)`}</button>{(['', ...KIND_NAMES] as const).map((kind) => { const count = rows.filter((row) => (!kind || row.kind === kind) && isOpen(row)).length;
        return <button key={kind} type="button" aria-pressed={!filter.farmers && filter.kind === kind} className={`gov-btn ${!filter.farmers && filter.kind === kind ? 'gov-btn-primary' : 'gov-btn-secondary'}`} onClick={() => set({ kind, farmers: false })}>{kind ? KINDS[kind].plural : 'All'}{count > 0 && ` (${count} open)`}</button>; })}</div>
      <div className="grid grid-cols-2 gap-3 text-sm lg:grid-cols-5"><label className="col-span-2 font-semibold lg:col-span-1">Search<input type="search" value={filter.query} onChange={(event) => set({ query: event.target.value })} className={input} /></label>
        <label className="font-semibold">Show<select value={filter.status} onChange={(event) => set({ status: event.target.value as ReportFilter['status'] })} className={input}><option value="open">Still open</option><option value="done">Finished</option><option value="">Everything</option></select></label>
        <label className="font-semibold">Barangay<select value={filter.barangay} onChange={(event) => set({ barangay: event.target.value })} className={input}><option value="">All</option>{barangays.map((item) => <option key={item}>{item}</option>)}</select></label>
        <label className="font-semibold">From<input type="date" value={filter.from} onChange={(event) => set({ from: event.target.value })} className={input} /></label><label className="font-semibold">Until<input type="date" value={filter.to} onChange={(event) => set({ to: event.target.value })} className={input} /></label></div></section>
    <section aria-label={name} className="overflow-hidden rounded-lg border border-gov-line bg-white"><h2 className="border-b border-gov-line p-4 text-lg font-bold">{name} ({visible.length})</h2>
      {!loaded ? <p role="status" className="p-4 text-sm">Loading reports…</p> : !visible.length ? <p className="p-4 text-sm">{rows.length ? 'No report matches. Try Everything under Show.' : 'No report yet.'}</p> :
        <ul className="divide-y divide-gov-line">{visible.slice(0, shown).map((row) => <li key={row.id}><button type="button" className="flex w-full cursor-pointer flex-wrap items-start justify-between gap-3 p-4 text-left text-sm hover:bg-gov-green-soft" onClick={() => setOpen(row)}>
          <span className="min-w-0 flex-1"><strong className="block text-base">{row.topic}</strong>{row.farmer_name || 'Whole barangay'}, {row.barangay}<span className="block text-gov-muted">{row.kind}, {dayText(row.happened_on)}{row.area_ha ? `, ${row.area_ha} ha` : ''}{row.source === 'Farmer' ? ', sent by the farmer' : ''}{row.has_photo ? ', with photo' : ''}</span></span>
          <span className={`rounded px-2 py-1 font-semibold ${STATUS_TONE[row.status]}`}>{statusName(row.kind, row.status)}</span></button></li>)}</ul>}
      {visible.length > shown && <button type="button" className="gov-btn gov-btn-secondary m-4" onClick={() => setShown(shown + 30)}>Show more ({visible.length - shown} left)</button>}</section>
    {adding && <ReportForm first={filter.kind || 'Farm inspection'} parcels={own} barangays={barangays} onClose={() => setAdding(false)} onSaved={(warning) => { setAdding(false); setNote(warning); saved(); }} />}
    {open && <ReportDetails contact={own.find((parcel) => parcel.tagNumber === open.parcel_id)?.contactNumber} onGive={onGive && own.some((parcel) => parcel.tagNumber === open.parcel_id) ? () => onGive(own.find((parcel) => parcel.tagNumber === open.parcel_id)!) : undefined} readOnly={!canWrite} report={open} staff={staff} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); saved(); }} />}
  </div>;
}
