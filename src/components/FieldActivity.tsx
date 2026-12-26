import { useEffect, useMemo, useState } from 'react';
import { stockAlerts } from '../data/stockAlerts';
import { newReportCount } from '../utils/fieldService';
import { supabaseClient } from '../utils/supabaseClient';
import { ClipboardCheck } from 'lucide-react';
import { harvestBoard, inputTotals, latestUpdates } from '../data/farmPlan';
import { getParcelSeasonOptions, getShortSeasonName, matchesSeasonFilter, seasonOrder, ACTIVE_SEASON } from '../data/seasonalProduction';
import { landConflicts } from '../data/landOverlap';
import { farmerKey } from '../data/officeRegistry';
import { isEligibleHarvest } from '../data/seedAnalytics';
import type { FarmParcel, GovernmentSubsidyProgram, PortalTab } from '../types';
import { OfficePanel } from './OfficeFormPrimitives';

type Props = { parcels: FarmParcel[]; onSelectParcel: (parcel: FarmParcel) => void };
const link = 'text-left font-semibold text-emerald-800 hover:underline';

/** Work waiting for the office, each linked to the page where it is done. */
export function OfficeTasks({ parcels, programs, onNavigate }: { parcels: FarmParcel[]; programs: GovernmentSubsidyProgram[]; onNavigate: (tab: PortalTab) => void }) {
  const [desk, setDesk] = useState({ reports: 0, stock: 0 });
  useEffect(() => { let active = true; void Promise.all([newReportCount(), supabaseClient.from('registry_stock').select('*'), supabaseClient.from('registry_distribution').select('*').eq('entry_type', 'Restock').limit(1000)]).then(([reports, stock, log]) => { if (!active) return;
    const today = new Date(Date.now() + 28800000).toISOString().slice(0, 10);
    setDesk({ reports, stock: (stock.data || []).filter((item) => { const alert = stockAlerts(item, log.data || [], today); return alert.state || alert.expiring; }).length }); }).catch(() => {}); return () => { active = false; }; }, []);
  const tasks = useMemo(() => {
    const active = parcels.filter((parcel) => !parcel.isArchived);
    return [
      { count: new Set(active.filter((parcel) => parcel.farmerVerificationStatus !== 'Verified by MAO' && parcel.farmerVerificationStatus !== 'Rejected').map(farmerKey)).size, one: 'farmer to verify', many: 'farmers to verify', tab: 'eartags' },
      { count: harvestBoard(active).filter((row) => row.status === 'Overdue').length, one: 'harvest past its date', many: 'harvests past their date', tab: 'eartags' },
      { count: active.filter((parcel) => landConflicts(parcel, active).length > 0).length, one: 'lot shared by two farmers', many: 'lots shared by more than one farmer', tab: 'map' },
      { count: desk.reports, one: 'new field report', many: 'new field reports', tab: 'field_reports' }, { count: desk.stock, one: 'stock item low or expiring', many: 'stock items low or expiring', tab: 'aid_stock' },
      { count: programs.filter((program) => program.status === 'Active').length, one: 'assistance program open', many: 'assistance programs open', tab: 'aid_programs' }
    ] as { count: number; one: string; many: string; tab: PortalTab }[];
  }, [parcels, programs, desk]);
  return <section aria-label="Office tasks" className="office-metric flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs">
    <strong className="flex items-center gap-2"><span className="flex h-6 w-6 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700"><ClipboardCheck className="h-3.5 w-3.5" /></span>Office tasks</strong>
    <div className="flex flex-wrap items-center gap-1 sm:gap-2">{tasks.map((task) => <button type="button" key={task.many} onClick={() => onNavigate(task.tab)} className="cursor-pointer rounded-lg px-2.5 py-1.5 text-left text-slate-600 hover:bg-slate-100 hover:text-slate-900">
      <strong className={`mr-1 tabular-nums ${task.count ? 'text-emerald-700' : 'text-slate-500'}`}>{task.count}</strong>
      <span>{task.count === 1 ? task.one : task.many}</span></button>)}</div>
  </section>;
}

export function HarvestWatch({ parcels, onSelectParcel }: Props) {
  const [choice, setChoice] = useState('');
  const board = useMemo(() => harvestBoard(parcels), [parcels]);
  const seasons = useMemo(() => getParcelSeasonOptions(parcels).filter((season) => seasonOrder(season) <= seasonOrder(ACTIVE_SEASON)), [parcels]);
  const season = seasons.includes(choice) ? choice : seasons.find((option) => matchesSeasonFilter(option, ACTIVE_SEASON)) || seasons[0] || '';
  const records = parcels.filter((parcel) => !parcel.isArchived).flatMap((parcel) => parcel.seasonalRecords || [])
    .filter((record) => matchesSeasonFilter(record.season, season));
  const harvested = records.filter(isEligibleHarvest);
  const inputs = inputTotals(records);
  const number = (value: number) => value.toLocaleString('en-PH', { maximumFractionDigits: 2 });
  const totals = [
    ['Harvests logged', harvested.length], ['Harvest (MT)', number(harvested.reduce((sum, record) => sum + record.actualProductionVolumeMt, 0))],
    ['Damaged crops', records.filter((record) => record.productionStatus === 'Crop Failure / Damaged').length],
    ['Seedlings', number(inputs.seedlings)], ['Seed used (kg)', number(inputs.seedKg)], ['Fertilizer (kg)', number(inputs.fertilizerKg)]
  ];
  return <OfficePanel title="Harvest watch" subtitle="Fields at 70% maturity or later. Open a farm to log its harvest."
    rightContent={<label className="flex items-center gap-2 text-xs font-semibold">Totals for
      <select aria-label="Harvest totals season" value={season} onChange={(event) => setChoice(event.target.value)} className="rounded border border-gov-line bg-white px-2 py-1.5">
        {seasons.map((option) => <option key={option} value={option}>{getShortSeasonName(option)}</option>)}
      </select></label>}>
    <dl className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">{totals.map(([label, value]) =>
      <div key={label} className="rounded bg-gov-canvas p-2"><dt className="text-xs text-gov-muted">{label}</dt>
        <dd className="mt-1 text-lg font-semibold tabular-nums">{value}</dd></div>)}</dl>
    {!board.length ? <p className="text-sm text-gov-muted">No field is close to harvest.</p> :
      <ul className="divide-y divide-gov-line text-sm">{board.slice(0, 12).map(({ parcel, status, daysLeft, date }) =>
        <li key={parcel.tagNumber} className="flex flex-wrap items-center justify-between gap-2 py-2">
          <span><button type="button" className={link} onClick={() => onSelectParcel(parcel)}>{parcel.raiserName}</button>
            <span className="block text-xs text-gov-muted">{parcel.barangay} · {parcel.variety || parcel.breed || 'Variety not recorded'}</span></span>
          <span className={`rounded px-2 py-1 text-xs font-semibold ${status === 'Overdue' ? 'bg-red-50 text-red-800' : status === 'Due' ? 'bg-amber-50 text-amber-900' : 'bg-emerald-50 text-emerald-800'}`}>
            {status === 'Overdue' ? `${-daysLeft} days overdue` : daysLeft === 0 ? 'Due today' : `${daysLeft} days left`} · {date}</span>
        </li>)}</ul>}
    {board.length > 12 && <p className="mt-2 text-xs text-gov-muted">Showing 12 of {board.length} fields.</p>}
  </OfficePanel>;
}

export function LatestUpdates({ parcels, onSelectParcel }: Props) {
  const updates = useMemo(() => latestUpdates(parcels.filter((parcel) => !parcel.isArchived)), [parcels]);
  return <OfficePanel title="Latest crop records" subtitle="Most recent planting and harvest entries, newest first">
    {!updates.length ? <p className="text-sm text-gov-muted">No crop records yet.</p> :
      <ul className="divide-y divide-gov-line text-sm">{updates.map(({ parcel, record, time }) =>
        <li key={parcel.tagNumber + record.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
          <span><button type="button" className={link} onClick={() => onSelectParcel(parcel)}>{parcel.raiserName}</button>
            <span className="block text-xs text-gov-muted">{parcel.barangay} · {record.seedVariety || 'Variety not recorded'} · {getShortSeasonName(record.season || '')} · {record.productionStatus}</span></span>
          <span className="text-xs text-gov-muted">{new Date(time).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' })}
            {record.lftOfficerName && ` · ${record.lftOfficerName}`}</span>
        </li>)}</ul>}
  </OfficePanel>;
}
