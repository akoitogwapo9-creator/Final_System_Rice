import { HarvestWeather } from '../components/HarvestWeather';
import { harvestMonths } from '../data/harvestAdvice';
import { calculateCropGrowthStage } from '../data/riceVarieties';
import { RecordChanges } from '../components/RecordChanges';
import { useEffect, useMemo, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { CalendarCheck, Download, Printer, RefreshCw } from 'lucide-react';
import { OfficeKpiStrip, OfficePanel, OFFICE_INPUT_CLASS, OFFICE_SELECT_CLASS } from '../components/OfficeFormPrimitives';
import { useApp } from '../context/AppContext';
import { BARANGAYS, isUserAuthorizedForBarangay } from '../data/barangays';
import { activityFeed, cropHealth, currentCrop, harvestRegistry } from '../data/officeViews';
import type { HealthLevel } from '../data/officeViews';
import { ACTIVE_SEASON } from '../data/seasonalProduction';
import type { FarmParcel, SeasonalProductionRecord } from '../types';
import { loadDistribution, printOfficeDocument } from '../utils/officeDistribution';
import type { DistributionEntry } from '../utils/officeDistribution';
import { saveCsv } from '../utils/download';
import { canUserRecordSeasonalProduction } from '../utils/rbac';

const today = () => new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);

export function PageHead({ title, text, children, part }: { title: string; text: string; children?: ReactNode; /** A part of a page that already has its own title. */ part?: boolean }) {
  const Title = part ? 'h2' : 'h1';
  return <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
    <div><Title className={`${part ? 'text-2xl' : 'text-3xl'} font-extrabold leading-tight tracking-tight text-gov-ink`}>{title}</Title><p className="mt-1 max-w-[70ch] text-sm text-slate-600">{text}</p></div>
    <div className="flex flex-wrap gap-2.5">{children}</div>
  </div>;
}

const useScopedParcels = () => {
  const { parcels, currentUser } = useApp();
  return useMemo(() => parcels.filter((parcel) => !parcel.isArchived && isUserAuthorizedForBarangay(currentUser, parcel.barangay)), [parcels, currentUser]);
};

export function HarvestReadyView({ onSelectParcel }: { onSelectParcel: (parcel: FarmParcel) => void }) {
  const { currentUser, addSeasonalRecord, updateSeasonalRecord } = useApp();
  const parcels = useScopedParcels();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('');
  const [editing, setEditing] = useState('');
  const [error, setError] = useState('');
  const rows = useMemo(() => harvestRegistry(parcels), [parcels]);
  const months = useMemo(() => harvestMonths(parcels.flatMap((parcel) => { const growth = calculateCropGrowthStage(parcel.plantingDate, parcel.variety || parcel.breed), crop = currentCrop(parcel); return growth.stage === 'N/A' || crop && (crop.actualHarvestDate || crop.productionStatus !== 'Standing Crop') ? [] : [{ date: growth.estimatedHarvestDate, barangay: parcel.barangay, area: Number(parcel.areaHa || parcel.weightKg || 0) }]; })), [parcels]);
  const statusOf = (row: typeof rows[number]) => row.upcoming ? 'Scheduled' : row.status;
  const text = query.trim().toLowerCase();
  const visible = rows.filter((row) => (!filter || statusOf(row) === filter) &&
    (!text || [row.parcel.raiserName, row.parcel.tagNumber, row.parcel.barangay, row.parcel.breed, row.buyer].some((value) => value?.toLowerCase().includes(text))));
  const count = (status: string) => rows.filter((row) => statusOf(row) === status).length;

  const save = (event: FormEvent<HTMLFormElement>, parcel: FarmParcel) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const crop = currentCrop(parcel);
    const fieldNotes = { ...crop?.fieldNotes, 'Harvest schedule': String(data.get('date') || ''), 'Harvest buyer': String(data.get('buyer') || '').trim(), 'Harvest hauler': String(data.get('hauler') || '').trim() };
    if (crop) updateSeasonalRecord(parcel.tagNumber, crop.id, { fieldNotes });
    else addSeasonalRecord(parcel.tagNumber, {
      season: parcel.croppingSeason || ACTIVE_SEASON, seedVariety: parcel.breed, seedType: (parcel.seedType || '') as SeasonalProductionRecord['seedType'],
      plantingDate: parcel.plantingDate || '', estimatedHarvestDate: rows.find((row) => row.parcel === parcel)?.date || '', harvestedAreaHa: Number(parcel.areaHa || parcel.weightKg) || undefined,
      actualProductionVolumeMt: 0, yieldMtPerHa: 0, productionStatus: 'Standing Crop', lftOfficerName: currentUser?.name || '', fieldNotes
    });
    setEditing('');
  };
  const slip = (row: typeof rows[number]) => {
    try {
      printOfficeDocument({ title: 'Harvest Schedule Slip', sections: [{ title: 'Harvest details', rows: [['Field', 'Details'], ['Farmer', row.parcel.raiserName], ['Farm parcel', row.parcel.tagNumber],
        ['Barangay', row.parcel.barangay], ['Rice variety', row.parcel.breed || 'Not recorded'], ['Area', `${Number(row.parcel.areaHa || row.parcel.weightKg || 0).toFixed(2)} ha`],
        ['Scheduled harvest', row.schedule], ['Buyer', row.buyer || 'Not recorded'], ['Hauler or vehicle', row.hauler || 'Not recorded']] }], signatories: ['Farmer', 'LFT Officer', 'Municipal Agriculture Office'] });
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'The slip could not be printed.'); }
  };

  return <div className="mx-auto max-w-7xl space-y-6">
    <PageHead title="Ready for Harvest" text="Fields at 70% maturity or later. Set a harvest day, print the slip, then log the result in the farm record.">
      <button type="button" className="gov-btn gov-btn-secondary" disabled={!rows.length} onClick={() => saveCsv('silago-ready-for-harvest', [['Farmer', 'Parcel', 'Barangay', 'Variety', 'Area (ha)', 'Estimated harvest', 'Status', 'Scheduled', 'Buyer', 'Hauler'],
        ...visible.map((row) => [row.parcel.raiserName, row.parcel.tagNumber, row.parcel.barangay, row.parcel.breed, Number(row.parcel.areaHa || row.parcel.weightKg || 0), row.date, statusOf(row), row.schedule, row.buyer, row.hauler])])}><Download className="h-4 w-4" /> Export CSV</button>
    </PageHead>
    {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
    <OfficeKpiStrip items={[{ label: 'Near harvest', value: rows.length, note: 'Fields to watch' }, { label: 'Scheduled', value: count('Scheduled'), note: 'With a harvest day' },
      { label: 'Due soon', value: count('Due'), note: 'Within 14 days' }, { label: 'Overdue', value: count('Overdue'), note: 'Past the estimated date' }]} />
    <HarvestWeather rows={rows} />
    {months.length > 0 && <details className="rounded-lg border border-gov-line bg-white p-4 text-sm"><summary className="cursor-pointer font-semibold text-gov-green">Harvest calendar by month</summary><div className="mt-3 overflow-x-auto"><table className="w-full min-w-[520px] text-left"><thead><tr>{['Month', 'Farms', 'Area (ha)', 'Barangays'].map((name) => <th key={name} scope="col" className="p-2">{name}</th>)}</tr></thead><tbody>{months.map((row) => <tr key={row.month} className="border-t border-gov-line"><th scope="row" className="p-2">{new Date(row.month + '-01T00:00:00Z').toLocaleDateString('en-PH', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</th><td className="p-2">{row.farms}</td><td className="p-2">{row.area}</td><td className="p-2">{row.places.join(', ')}</td></tr>)}</tbody></table></div><p className="mt-2 text-gov-muted">Every standing crop with a planting date, from its variety’s usual number of days.</p></details>}
    <OfficePanel title="Harvest registry" noPadding rightContent={<>
      <input type="search" aria-label="Search harvest registry" placeholder="Farmer, parcel, barangay or buyer" value={query} onChange={(event) => setQuery(event.target.value)} className={`${OFFICE_INPUT_CLASS} sm:w-72`} />
      <select aria-label="Harvest status" value={filter} onChange={(event) => setFilter(event.target.value)} className={`${OFFICE_SELECT_CLASS} sm:w-44`}><option value="">All statuses</option>{['Scheduled', 'Overdue', 'Due', 'Ripening'].map((status) => <option key={status}>{status}</option>)}</select></>}>
      {!visible.length ? <p className="p-6 text-sm">{rows.length ? 'No field matches this search.' : 'No field is near harvest. Record planting dates to see them here.'}</p> :
        <ul className="divide-y divide-gov-line">{visible.map((row) => <li key={row.parcel.tagNumber} className="space-y-3 px-5 py-4 text-sm sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><button type="button" className="text-left font-bold text-emerald-800 hover:underline" onClick={() => onSelectParcel(row.parcel)}>{row.parcel.raiserName}</button>
              <p className="text-slate-600">{row.parcel.barangay}, {row.parcel.breed || 'variety not recorded'}. Estimated {row.date}{row.daysLeft < 0 ? `, ${-row.daysLeft} days late` : ''}.</p>
              {row.schedule && <p className="font-semibold text-emerald-800">{row.upcoming ? 'Harvest on' : 'Was scheduled for'} {row.schedule}{row.buyer && `, buyer ${row.buyer}`}</p>}</div>
            <div className="flex flex-wrap items-center gap-2"><span className={`rounded-full px-3 py-1 text-xs font-bold ${{ Scheduled: 'bg-emerald-100 text-emerald-900', Overdue: 'bg-red-50 text-red-800', Due: 'bg-amber-100 text-amber-950', Ripening: 'bg-slate-100 text-slate-800' }[statusOf(row)]}`}>{statusOf(row)}</span>
              {row.schedule && <button type="button" className="gov-btn gov-btn-secondary" onClick={() => slip(row)}><Printer className="h-4 w-4" /> Print slip</button>}
              {canUserRecordSeasonalProduction(currentUser, row.parcel.barangay) && <button type="button" aria-expanded={editing === row.parcel.tagNumber} className="gov-btn gov-btn-primary" onClick={() => setEditing(editing === row.parcel.tagNumber ? '' : row.parcel.tagNumber)}><CalendarCheck className="h-4 w-4" /> {row.schedule ? 'Change schedule' : 'Schedule harvest'}</button>}</div>
          </div>
          {editing === row.parcel.tagNumber && <form onSubmit={(event) => save(event, row.parcel)} className="grid items-end gap-3 rounded-xl bg-emerald-50 p-4 sm:grid-cols-4">
            <label className="font-semibold">Harvest day<input type="date" name="date" required min={today()} defaultValue={row.upcoming ? row.schedule : row.date > today() ? row.date : today()} className={OFFICE_INPUT_CLASS} /></label>
            <label className="font-semibold">Buyer<input name="buyer" maxLength={120} defaultValue={row.buyer} className={OFFICE_INPUT_CLASS} /></label>
            <label className="font-semibold">Hauler or vehicle<input name="hauler" maxLength={120} defaultValue={row.hauler} className={OFFICE_INPUT_CLASS} /></label>
            <button className="gov-btn gov-btn-primary">Save schedule</button></form>}
        </li>)}</ul>}
    </OfficePanel>
  </div>;
}

const levelStyle: Record<HealthLevel, string> = { Red: 'bg-red-600', Yellow: 'bg-amber-400', Green: 'bg-emerald-600', 'No recent record': 'bg-slate-300' };

export function CropHealthView({ onOpenHarvest }: { onOpenHarvest: () => void }) {
  const { currentUser } = useApp();
  const parcels = useScopedParcels();
  const [level, setLevel] = useState<HealthLevel | ''>('');
  const rows = useMemo(() => cropHealth(parcels, BARANGAYS.map((barangay) => barangay.name).filter((name) => isUserAuthorizedForBarangay(currentUser, name))), [parcels, currentUser]);
  const visible = rows.filter((row) => !level || row.level === level);
  const count = (value: HealthLevel) => rows.filter((row) => row.level === value).length;
  const table = [['Barangay', 'Level', 'Farms', 'Records in 12 months', 'Damaged crops', 'Highest kuhol damage (%)', 'Late harvests', 'Notes'],
    ...rows.map((row) => [row.barangay, row.level, row.farms, row.records, row.damaged, row.kuhol, row.overdue, row.notes.join('; ')])];
  return <div className="mx-auto max-w-7xl space-y-6">
    <PageHead title="Barangay Crop Health" text="Condition of each barangay from field records in the last 12 months. Record damage and golden kuhol in the harvest log to keep this current.">
      <button type="button" className="gov-btn gov-btn-secondary" onClick={() => saveCsv('silago-crop-health', table)}><Download className="h-4 w-4" /> Export CSV</button>
      <button type="button" className="gov-btn gov-btn-primary" onClick={() => printOfficeDocument({ title: 'Barangay Crop Health Report', sections: [{ title: `As of ${today()}`, rows: table }], signatories: ['Prepared by', 'Municipal Agriculturist'] })}><Printer className="h-4 w-4" /> Print report</button>
    </PageHead>
    <OfficeKpiStrip items={[{ label: 'Green', value: count('Green'), note: 'No problem recorded' }, { label: 'Yellow', value: count('Yellow'), note: 'Needs a field check' }, { label: 'Red', value: count('Red'), note: 'Serious damage recorded' }, { label: 'No recent record', value: count('No recent record'), note: 'Condition unknown' }]} />
    <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by level">{(['', 'Red', 'Yellow', 'Green', 'No recent record'] as const).map((value) => <button key={value} type="button" aria-pressed={level === value} onClick={() => setLevel(value)} className={`gov-btn ${level === value ? 'gov-btn-primary' : 'gov-btn-secondary'}`}>{value || 'All levels'}</button>)}</div>
    {!visible.length ? <p className="text-sm">No barangay is at this level.</p> : <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{visible.map((row) => <li key={row.barangay} className="office-metric p-5 text-sm">
      <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-bold">{row.barangay}</h2><span className="flex items-center gap-2 text-xs font-bold"><span aria-hidden="true" className={`h-3 w-3 rounded-full ${levelStyle[row.level]}`} />{row.level}</span></div>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1">{[['Farms', row.farms], ['Recent records', row.records], ['Damaged crops', row.damaged], ['Kuhol damage', `${row.kuhol}%`], ['Late harvests', row.overdue]].map(([label, value]) => <div key={label} className="flex justify-between"><dt className="text-slate-600">{label}</dt><dd className="font-bold tabular-nums">{value}</dd></div>)}</dl>
      {row.notes.length > 0 && <p className="mt-3 rounded-lg bg-amber-50 p-2 text-amber-950">{row.notes.join('. ')}</p>}
      {row.overdue > 0 && <button type="button" onClick={onOpenHarvest} className="mt-3 font-semibold text-emerald-800 hover:underline">See late harvests</button>}
    </li>)}</ul>}
    <p className="text-sm text-slate-600">Red: a quarter or more of recent crops were damaged, or kuhol damage reached 30%. Yellow: any damage, kuhol damage of 10% or more, or a late harvest.</p>
  </div>;
}

/** Finished work, and for the Central Admin every change made to a record. */
export function ActivityLogView() {
  const { permissions } = useApp();
  const [view, setView] = useState<'work' | 'changes'>('work');
  const parcels = useScopedParcels();
  const [releases, setReleases] = useState<DistributionEntry[]>([]);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [module, setModule] = useState('');
  const [query, setQuery] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [limit, setLimit] = useState(50);
  useEffect(() => {
    let active = true;
    setLoading(true);
    loadDistribution().then((entries) => { if (active) { setReleases(entries); setFailed(false); } }).catch(() => { if (active) setFailed(true); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload]);
  const feed = useMemo(() => activityFeed(parcels, releases), [parcels, releases]);
  const text = query.trim().toLowerCase();
  const visible = feed.filter((entry) => (!module || entry.module === module) && (!from || entry.time >= Date.parse(from + 'T00:00:00+08:00')) && (!to || entry.time < Date.parse(to + 'T00:00:00+08:00') + 86400000) &&
    (!text || `${entry.staff} ${entry.record} ${entry.barangay} ${entry.detail}`.toLowerCase().includes(text)));
  const when = (time: number) => new Date(time).toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' });
  const table = () => [['Date and time', 'Staff', 'Module', 'Barangay', 'Record', 'Details'], ...visible.map((entry) => [when(entry.time), entry.staff || 'Not recorded', entry.module, entry.barangay, entry.record, entry.detail])];
  return <div className="mx-auto max-w-7xl space-y-6">
    <PageHead title="Activity Log" text={permissions.isCentralAdmin ? 'Finished work shows what was recorded. Changes to records shows who added, edited or deleted something. Only the super admin sees sign-ins and account changes.' : 'Registrations, verifications, crop records and releases.'}>
      {view === 'work' && <>
      <button type="button" className="gov-btn gov-btn-secondary" onClick={() => setReload((value) => value + 1)}><RefreshCw className="h-4 w-4" /> Refresh</button>
      <button type="button" className="gov-btn gov-btn-secondary" disabled={!visible.length} onClick={() => saveCsv('silago-activity', table())}><Download className="h-4 w-4" /> Export CSV</button>
      <button type="button" className="gov-btn gov-btn-secondary" disabled={!visible.length} onClick={() => printOfficeDocument({ title: 'Registry Activity Log', sections: [{ title: `${from || 'Start'} to ${to || today()}`, rows: table().slice(0, 501) }], signatories: ['Prepared by', 'Municipal Agriculturist'] })}><Printer className="h-4 w-4" /> Print</button></>}
    </PageHead>
    {permissions.isCentralAdmin && <div role="group" aria-label="What to show" className="flex flex-wrap gap-2">{([['work', 'Finished work'], ['changes', 'Changes to records']] as const).map(([id, name]) => <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)} className={`gov-btn min-h-11 ${view === id ? 'gov-btn-primary' : 'gov-btn-secondary'}`}>{name}</button>)}</div>}
    {view === 'changes' ? <OfficePanel title="Changes to records" noPadding><RecordChanges /></OfficePanel> : <>
    {failed && <p role="alert" className="text-sm text-red-800">Releases could not be loaded, so this list is incomplete. Check the connection and refresh.</p>}
    <OfficePanel title={`${visible.length} ${visible.length === 1 ? 'entry' : 'entries'}`} noPadding>
      <div className="grid gap-3 border-b border-gov-line p-5 text-sm sm:grid-cols-2 lg:grid-cols-5">
        <label className="font-semibold">Search<input type="search" placeholder="Staff, farmer or record" value={query} onChange={(event) => setQuery(event.target.value)} className={OFFICE_INPUT_CLASS} /></label>
        <label className="font-semibold">Module<select value={module} onChange={(event) => setModule(event.target.value)} className={OFFICE_SELECT_CLASS}><option value="">All modules</option>{['Registration', 'Verification', 'Crop records', 'Distribution'].map((name) => <option key={name}>{name}</option>)}</select></label>
        <label className="font-semibold">From<input type="date" value={from} onChange={(event) => setFrom(event.target.value)} className={OFFICE_INPUT_CLASS} /></label>
        <label className="font-semibold">To<input type="date" value={to} onChange={(event) => setTo(event.target.value)} className={OFFICE_INPUT_CLASS} /></label>
        <button type="button" className="gov-btn gov-btn-secondary self-end" onClick={() => { setQuery(''); setModule(''); setFrom(''); setTo(''); }}>Clear filters</button>
      </div>
      {!visible.length ? <p className="p-6 text-sm">{loading ? 'Loading activity…' : 'No activity matches these filters.'}</p> : <div className="overflow-x-auto"><table className="w-full min-w-[820px] text-left text-sm">
        <thead><tr>{['Date and time', 'Staff', 'Module', 'Barangay', 'Record', 'Details'].map((label) => <th key={label} scope="col" className="p-3">{label}</th>)}</tr></thead>
        <tbody>{visible.slice(0, limit).map((entry) => <tr key={entry.id} className="border-t border-gov-line"><td className="whitespace-nowrap p-3">{when(entry.time)}</td><td className="p-3">{entry.staff || 'Not recorded'}</td><td className="p-3">{entry.module}</td><td className="p-3">{entry.barangay}</td><td className="p-3">{entry.record}</td><td className="p-3">{entry.detail}</td></tr>)}</tbody></table></div>}
      {visible.length > limit && <button type="button" className="gov-btn gov-btn-secondary m-5" onClick={() => setLimit(limit + 50)}>Show 50 more</button>}
    </OfficePanel></>}
  </div>;
}
