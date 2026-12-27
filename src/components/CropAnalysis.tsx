import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Download } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { matchesWords, rankBeneficiaries, releaseDate, dayText } from '../data/aidPriority';
import { BARANGAYS, getBarangayLabel, getBarangayPublicSector, getBarangayZone, matchBarangay } from '../data/barangays';
import { analyseFarm, limitsOf, NOT_ENOUGH, pestReports, REFERENCES, sacksOf, seedPlan, stockFor } from '../data/cropAnalysis';
import type { FarmAnalysis } from '../data/cropAnalysis';
import { cropStage, currentStep, fertilizerPlan, STAGES, weatherNow } from '../data/cropGuide';
import { farmerKey, farmLabel } from '../data/officeRegistry';
import { outlook } from '../data/outlook';
import type { Day } from '../data/outlook';
import { calculateCropGrowthStage } from '../data/riceVarieties';
import { ACTIVE_SEASON, getSeasonIdentity, getSeasonOptions, getShortSeasonName, matchesSeasonFilter, seasonOrder } from '../data/seasonalProduction';
import { areaOf, areaProblem, bySeason, compareVarieties, cropIn, estimateYield, forecastFarms, groupHarvests, harvestFrom, MIN_GROWERS, MIN_HARVESTS, readHistory, testOnPast, varietyKey, varietyName, waterOf } from '../data/yieldForecast';
import type { Compare, Kind, Tested } from '../data/yieldForecast';
import type { FarmParcel, PortalTab } from '../types';
import { loadAnalyses, reviewAnalysis, saveAnalysis, writeSummary } from '../utils/analyses';
import type { SavedAnalysis } from '../utils/analyses';
import { loadChecks } from '../utils/cropChecks';
import type { CropCheck } from '../utils/cropChecks';
import { saveCsv } from '../utils/download';
import { loadDistribution } from '../utils/officeDistribution';
import type { DistributionEntry, StockItem } from '../utils/officeDistribution';
import { supabaseClient } from '../utils/supabaseClient';

const field = 'mt-1 block w-full rounded-md border border-gov-line-strong bg-white px-3 py-2.5 text-sm text-gov-ink';
const box = 'rounded-lg border border-gov-line p-4';
const num = (value: number, digits = 2) => value.toLocaleString('en-PH', { maximumFractionDigits: digits, minimumFractionDigits: digits });
const whole = (value: number) => Math.round(value).toLocaleString('en-PH');
const many = (count: number, one: string, more = one + 's') => `${count.toLocaleString('en-PH')} ${count === 1 ? one : more}`;
const Ref = ({ to }: { to: keyof typeof REFERENCES }) => <a href={REFERENCES[to][1]} target="_blank" rel="noreferrer" className="font-semibold text-gov-green underline">{REFERENCES[to][0]}</a>;

/** One measure per row, with its value and supporting records written beside the bar. */
function Bars({ label, rows, empty }: { label: string; rows: { name: string; value: number; text: string; note?: string }[]; empty: string }) {
  const top = Math.max(...rows.map((row) => row.value), 0);
  if (!rows.length) return <p className="text-sm text-gov-muted">{empty}</p>;
  return <ul aria-label={label} className="space-y-3 text-sm">{rows.map((row) => <li key={row.name}>
    <div className="flex flex-wrap items-baseline justify-between gap-x-4"><strong>{row.name}</strong><span className="font-semibold tabular-nums">{row.text}</span></div>
    <span aria-hidden="true" className="mt-1 block h-2.5 rounded-r bg-gov-canvas"><span className="block h-full rounded-r bg-gov-green" style={{ width: `${top ? row.value / top * 100 : 0}%` }} /></span>
    {row.note && <span className="mt-0.5 block text-gov-muted">{row.note}</span>}</li>)}</ul>;
}

function Trend({ rows }: { rows: ReturnType<typeof bySeason> }) {
  const shown = rows.filter((row) => row.harvests).slice(-8);
  if (shown.length < 2) return <p className="text-sm text-gov-muted">A trend needs completed harvests from two seasons.</p>;
  const top = Math.max(...shown.map((row) => row.yield)) * 1.2, x = (index: number) => 40 + index * 520 / (shown.length - 1), y = (value: number) => 150 - value / top * 120;
  return <svg viewBox="0 0 600 185" role="img" aria-label={`Yield per hectare by season: ${shown.map((row) => `${row.name} ${num(row.yield)}`).join(', ')}`} className="w-full">
    <line x1="20" x2="580" y1="150" y2="150" stroke="var(--color-gov-line-strong)" />
    <polyline fill="none" stroke="var(--color-gov-green)" strokeWidth="2" points={shown.map((row, index) => `${x(index)},${y(row.yield)}`).join(' ')} />
    {shown.map((row, index) => <g key={row.order}><title>{`${row.name}: ${num(row.yield)} MT/ha, ${many(row.harvests, 'harvest')}`}</title><circle cx={x(index)} cy={y(row.yield)} r="5" fill="var(--color-gov-green)" stroke="#fff" strokeWidth="2" />
      <text x={x(index)} y={y(row.yield) - 12} textAnchor="middle" fontSize="14" fontWeight="700" fill="var(--color-gov-ink)">{num(row.yield)}</text><text x={x(index)} y="172" textAnchor="middle" fontSize="13" fill="var(--color-gov-muted)">{row.name}</text></g>)}</svg>;
}

function Accuracy({ tested }: { tested: Tested }) {
  if (!tested.points.length) return <p className="text-sm text-gov-muted">Nothing to test yet. This needs harvests from two seasons of the same kind, such as two wet seasons.</p>;
  const top = Math.max(...tested.points.flatMap(({ row, predicted }) => [row.yield, predicted])) * 1.1, at = (value: number) => value / top * 250;
  return <div className="space-y-2 text-sm"><p><strong>Off by {num(tested.error!)} MT/ha on average, or {whole(tested.percent!)}%.</strong> {many(tested.points.length, 'past harvest was', 'past harvests were')} estimated using only the seasons before {tested.points.length === 1 ? 'it' : 'them'}. Dots on the line were exact.</p>
    <svg viewBox="0 0 330 305" role="img" aria-label="Actual yield compared with predicted yield" className="w-full max-w-sm">
      <path d="M45 10V260H295" fill="none" stroke="var(--color-gov-line-strong)" /><line x1="45" y1="260" x2="295" y2="10" stroke="var(--color-gov-muted)" strokeDasharray="4 4" />
      {tested.points.slice(-400).map(({ row, predicted }) => <circle key={`${row.tag}/${row.order}`} cx={45 + at(predicted)} cy={260 - at(row.yield)} r="4" fill="var(--color-gov-green)" fillOpacity=".65" stroke="#fff"><title>{`${row.name || 'Variety not recorded'}, ${row.barangay}: predicted ${num(predicted)}, actual ${num(row.yield)} MT/ha`}</title></circle>)}
      <g fontSize="13" fill="var(--color-gov-muted)"><text x="170" y="296" textAnchor="middle">Predicted MT/ha</text><text x="14" y="135" textAnchor="middle" transform="rotate(-90 14 135)">Actual MT/ha</text><text x="295" y="276" textAnchor="middle">{num(top, 1)}</text><text x="40" y="16" textAnchor="end">{num(top, 1)}</text><text x="45" y="276" textAnchor="middle">0</text></g></svg></div>;
}

const Lines = ({ title, items }: { title: string; items: ReactNode[] }) => <div><h4 className="font-bold">{title}</h4>{items.length ? <ul className="mt-1 list-disc space-y-1 pl-5">{items.map((item, index) => <li key={index}>{item}</li>)}</ul> : <p className="mt-1">None.</p>}</div>;
const Facts = ({ rows }: { rows: [string, ReactNode][] }) => <dl className="space-y-2">{rows.map(([name, value]) => <div key={name}><dt className="text-gov-muted">{name}</dt><dd className="font-semibold">{value}</dd></div>)}</dl>;

type View = 'all' | 'farm' | 'past' | 'saved';
const PRODUCTS = ['Complete (14-14-14)', 'Urea (46-0-0)', 'Complete (14-14-14) and Urea (46-0-0)', 'Organic'];
const COMPARE: [Compare, string][] = [['variety', 'Rice variety'], ['type', 'Hybrid and inbred'], ['kind', 'Wet and dry season'], ['water', 'Irrigated, rainfed and upland'], ['land', 'Coastal, upland and lowland barangays'], ['barangay', 'Barangay'], ['product', 'Fertilizer recorded']];
const statusName = { Pending: 'Pending Agricultural Officer Review', Approved: 'Approved', 'Not approved': 'Not approved' } as const;

/** The actual harvest for a saved analysis, read from the harvest log so later corrections follow. */
function outcome(row: SavedAnalysis, parcels: FarmParcel[]) {
  const record = parcels.find((parcel) => parcel.tagNumber === row.parcel_id)?.seasonalRecords?.find((item) => matchesSeasonFilter(item.season, row.season) && item.productionStatus !== 'Standing Crop' && item.productionStatus !== 'Not recorded');
  if (!record) return null;
  const actual = record.productionStatus === 'Harvest Completed' ? record.actualProductionVolumeMt : 0;
  return { actual, damaged: record.productionStatus !== 'Harvest Completed', error: row.estimated_mt === null ? null : actual - Number(row.estimated_mt) };
}

export function CropAnalysis({ barangay, onBarangay, onNavigate, onGive }: { barangay: string; onBarangay: (name: string) => void; onNavigate: (tab: PortalTab) => void; onGive: (parcel: FarmParcel) => void }) {
  const { parcels, currentUser, activeSeason, barangayProfiles, registryPreferences, subsidyPrograms, subsidyHistory, subsidyClaims } = useApp();
  const sackKg = registryPreferences.sackKg, userId = currentUser?.id || currentUser?.username || '';
  const current = getSeasonIdentity(activeSeason) ? activeSeason : ACTIVE_SEASON;
  const next = getSeasonOptions([current]).filter((item) => seasonOrder(item) === seasonOrder(current) + 1)[0] || '';
  const [view, setView] = useState<View>('all');
  const [season, setSeason] = useState(current);
  const [variety, setVariety] = useState(''), [water, setWater] = useState(''), [land, setLand] = useState(''), [stage, setStage] = useState('');
  const [planted, setPlanted] = useState(true), [unverified, setUnverified] = useState(false);
  const [unit, setUnit] = useState<'MT' | 'sacks'>('MT'), [compare, setCompare] = useState<Compare>('variety');
  const [checks, setChecks] = useState<CropCheck[]>([]), [saved, setSaved] = useState<SavedAnalysis[] | null>(null), [ready, setReady] = useState(false), [kept, setKept] = useState(false);
  const [stock, setStock] = useState<StockItem[]>([]), [log, setLog] = useState<DistributionEntry[]>([]);
  const [days, setDays] = useState<{ place: string; list: Day[] }>({ place: '', list: [] });
  const [tag, setTag] = useState(''), [search, setSearch] = useState('');
  const [aiReady, setAiReady] = useState(false), [summary, setSummary] = useState(''), [busy, setBusy] = useState(''), [notice, setNotice] = useState({ text: '', bad: false });

  const landOf = useMemo(() => { const known = new Map<string, string>(); return (parcel: FarmParcel) => { if (!known.has(parcel.barangay)) { const zone = getBarangayZone(parcel.barangay, barangayProfiles); known.set(parcel.barangay, /coast/i.test(zone) ? 'Coastal' : /upland/i.test(zone) ? 'Upland' : /lowland|plain/i.test(zone) ? 'Lowland' : 'Not classified'); } return known.get(parcel.barangay)!; }; }, [barangayProfiles]);
  const history = useMemo(() => readHistory(parcels, landOf), [parcels, landOf]);
  const tested = useMemo(() => testOnPast(history), [history]);
  const reports = useMemo(() => pestReports(parcels, checks), [parcels, checks]);
  const kind = (getSeasonIdentity(season)?.kind || 'Dry') as Kind;
  const stageOf = (parcel: FarmParcel) => { const crop = cropIn(parcel, season); return crop?.status === 'Standing Crop' || crop?.status === 'Not recorded' ? cropStage(calculateCropGrowthStage(crop.plantingDate, crop.record?.seedVariety || parcel.variety || parcel.breed)) : crop ? '' : 'plan'; };

  const inPlace = (name: string) => barangay === 'ALL' || (barangay.startsWith('SECTOR:') ? getBarangayPublicSector(name, barangayProfiles) === barangay.slice(7) : matchBarangay(name, barangay));
  const filters = useDeferredValue([barangay, season, variety, water, land, stage, planted, unverified].join('/'));
  const scope = useMemo(() => parcels.filter((parcel) => !parcel.isArchived && inPlace(parcel.barangay) && (!land || landOf(parcel) === land) && (!stage || stageOf(parcel) === stage)
    && (!water || waterOf(cropIn(parcel, season)?.record?.ecosystem || parcel.ecosystem || parcel.purpose) === water) && (!variety || cropIn(parcel, season)?.variety === variety)), [parcels, filters, landOf]);
  const forecast = useMemo(() => forecastFarms(scope, history, { season, planted, unverified }), [scope, history]);
  const past = useMemo(() => { const fits = (row: { barangay: string; variety: string; water: string; land: string }) => inPlace(row.barangay) && (!variety || row.variety === variety) && (!water || row.water === water) && (!land || row.land === land);
    return { harvests: history.harvests.filter(fits), losses: history.losses.filter(fits) }; }, [history, filters]);
  const varieties = useMemo(() => [...new Set(parcels.flatMap((parcel) => [varietyKey(parcel.variety || parcel.breed), ...(parcel.seasonalRecords || []).map((record) => varietyKey(record.seedVariety))]))].filter(Boolean).sort(), [parcels]);
  const pests = reports.filter((report) => inPlace(report.barangay));
  const toVerify = scope.filter((parcel) => parcel.parcelVerificationStatus !== 'Verified by MAO');
  // One recommendation for each kind of field in the area.
  const fields = useMemo(() => [...new Set(scope.map((parcel) => waterOf(parcel.ecosystem || parcel.purpose)))].sort().map((name) => {
    const farms = scope.filter((parcel) => waterOf(parcel.ecosystem || parcel.purpose) === name), seed = seedPlan(history, { kind, water: name, land: land || '', planting: new Date() });
    const steps = fertilizerPlan(weatherNow(), 1), due = new Map<string, number>();
    for (const parcel of farms) { const now = stageOf(parcel), step = now && now !== 'ripening' ? steps.find((item) => item.id === currentStep(now as typeof STAGES[number][0])) : undefined; if (step && cropIn(parcel, season)) due.set(step.what, (due.get(step.what) || 0) + 1); }
    return { name: name ? name[0].toUpperCase() + name.slice(1) : 'Water supply not recorded', farms: farms.length, seed, due: [...due] };
  }), [scope, history]);

  const place = tag ? parcels.find((parcel) => parcel.tagNumber === tag)?.barangay || '' : BARANGAYS.some((item) => item.name === barangay) ? barangay : BARANGAYS[0].name;
  const refresh = async () => { try { const found = await loadAnalyses(); setSaved(found.rows); setKept(found.kept); setReady(true); } catch (reason) { setNotice({ text: reason instanceof Error ? reason.message : 'The saved analyses could not be loaded.', bad: true }); } };
  useEffect(() => {
    let active = true;
    loadChecks(userId).then((rows) => { if (active) setChecks(rows); }).catch(() => {});
    void supabaseClient.from('registry_stock').select('*').then(({ data }) => { if (active && data) setStock(data); });
    loadDistribution(true).then((rows) => { if (active) setLog(rows); }).catch(() => {});
    fetch('/api/health').then((response) => response.json()).then((health) => { if (active) setAiReady(!!health.geminiConfigured); }).catch(() => {});
    void refresh();
    return () => { active = false; };
  }, [userId]);
  useEffect(() => {
    // The barangay center is sent to the weather service, never the farm's own location.
    const town = BARANGAYS.find((item) => matchBarangay(place, item.name));
    let active = true; setDays({ place, list: [] });
    if (town) outlook(town.lat, town.lng).then((list) => { if (active) setDays({ place, list }); }).catch(() => {});
    return () => { active = false; };
  }, [place]);
  useEffect(() => { setSummary(''); }, [filters]);

  const parcel = parcels.find((item) => item.tagNumber === tag && !item.isArchived);
  const analysis = parcel ? analyseFarm({ parcel, season, history, reports, days: days.place === parcel.barangay ? days.list : [], land: landOf(parcel) }) : null;
  const amount = (mt: number) => unit === 'MT' ? `${num(mt)} MT` : `${whole(sacksOf(mt, sackKg))} sacks`;
  const wet = days.list.filter((day) => day.rain >= 20).length;
  const counted = forecast.rows.length, left = forecast.excluded.reduce((sum, row) => sum + row.farms.length, 0);
  const seasonBars = bySeason(past).filter((row) => row.harvests);
  const recorded = [`${many(scope.length, 'registered farm')}, ${num(scope.filter((item) => !areaProblem(item)).reduce((sum, item) => sum + areaOf(item), 0))} ha of rice land with a usable area`, `${many(history.harvests.length, 'completed harvest')} can be used. ${many(history.losses.length, 'damaged crop')} and ${many(history.problems.length, 'record')} to correct are kept apart`,
    pests.length ? `Pests or diseases reported in 12 months: ${[...new Set(pests.map((row) => row.name))].slice(0, 5).join(', ')}` : 'No pest or disease was reported here in 12 months', ...(days.list.length ? [`Weather for the next 7 days: ${wet ? `heavy rain on ${many(wet, 'day')}` : 'no heavy rain'}`] : [])];
  const estimated = counted ? [`${num(forecast.typical)} MT from ${many(counted, 'farm')}, or about ${whole(sacksOf(forecast.typical, sackKg))} sacks of ${sackKg} kg`, `Likely between ${num(forecast.low)} and ${num(forecast.high)} MT`, ...(tested.error === null ? [] : [`On past harvests this method was off by ${num(tested.error)} MT/ha on average`])] : [NOT_ENOUGH];
  const advised = [...fields.filter((row) => row.seed.name).map((row) => `${row.name} farms: ${row.seed.name}, based on ${row.seed.basis}`), ...fields.flatMap((row) => row.due.map(([what, farms]) => `${row.name}: ${many(farms, 'farm is', 'farms are')} at the stage for ${what}`)),
    ...(pests.length ? ['Use hand picking, water control and clean dikes first. Spray only after an officer confirms the pest and the product'] : [])];
  const actions = [...(toVerify.length ? [`Verify ${many(toVerify.length, 'farm')}`] : []), ...(history.problems.length ? [`Correct ${many(history.problems.length, 'harvest record')}`] : []), ...(pests.some((row) => !row.checked) ? [`Confirm ${many(pests.filter((row) => !row.checked).length, 'pest report')} in the field`] : []), ...(saved?.some((row) => row.status === 'Pending') ? [`Review ${many(saved.filter((row) => row.status === 'Pending').length, 'saved analysis', 'saved analyses')}`] : [])];
  const missing = forecast.excluded.map((row) => `${row.reason}: ${many(row.farms.length, 'farm')}`);

  const run = async (name: string, work: () => Promise<string>) => { setBusy(name); setNotice({ text: '', bad: false }); try { setNotice({ text: await work(), bad: false }); } catch (reason) { setNotice({ text: reason instanceof Error ? reason.message : 'Try again.', bad: true }); } finally { setBusy(''); } };
  const save = () => run('save', async () => {
    const { estimate, area, seed, fertilizer } = analysis!, made = estimate && harvestFrom(area, estimate.yield, sackKg), round = (value: number) => Math.round(value * 1000) / 1000;
    await saveAnalysis({ id: crypto.randomUUID(), parcel_id: analysis!.parcel.tagNumber, season: getShortSeasonName(season), records_used: estimate?.harvests || 0, seed: seed.name, fertilizer: [fertilizer.product, fertilizer.quantity].filter(Boolean).join(': ').slice(0, 500), pest: analysis!.pests.map((row) => `${row.name}: ${row.now}`).join(' ').slice(0, 500),
      area_ha: area > 0 ? area : null, estimated_mt: made ? round(made.mt) : null, low_mt: estimate ? round(area * estimate.low) : null, high_mt: estimate ? round(area * estimate.high) : null, sacks: made ? Math.round(made.sacks) : null, sack_kg: sackKg, limitations: limitsOf(analysis!).join('. ').slice(0, 2000) },
      { farmer_id: analysis!.parcel.farmerGroupId || '', farmer_name: analysis!.parcel.raiserName, barangay: analysis!.parcel.barangay });
    await refresh(); return 'Saved for review. Open Saved analyses to approve it.';
  });

  const select = (label: string, value: string, change: (value: string) => void, options: [string, string][]) => <label className="block text-sm font-semibold">{label}<select aria-label={label} value={value} onChange={(event) => change(event.target.value)} className={field}>{options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>;
  const found = search.trim() ? parcels.filter((item) => !item.isArchived && matchesWords(`${item.raiserName} ${item.barangay} ${item.tagNumber}`, search)) : [];
  const Unit = <div role="group" aria-label="Show amounts in" className="flex gap-2">{(['MT', 'sacks'] as const).map((id) => <button key={id} type="button" aria-pressed={unit === id} onClick={() => setUnit(id)} className={`gov-btn gov-btn-sm ${unit === id ? 'gov-btn-primary' : 'gov-btn-secondary'}`}>{id === 'MT' ? 'Metric tons' : `Sacks of ${sackKg} kg`}</button>)}</div>;

  return <section aria-labelledby="analysis-title" className="space-y-5 rounded-xl border border-gov-line bg-white p-4 text-sm leading-relaxed sm:p-6">
    <div><h2 id="analysis-title" className="text-xl font-bold">AI Agricultural Analysis &amp; Harvest Yield Forecast</h2>
      <p className="mt-1 max-w-3xl">Estimates come from completed harvests in this registry. Every recommendation waits for an agricultural officer, and nothing is given out automatically.</p></div>
    <div role="group" aria-label="Analysis" className="flex flex-wrap gap-2">{([['all', 'Harvest forecast'], ['farm', 'Check one farm'], ['past', 'Past harvests'], ['saved', `Saved analyses${saved ? ` (${saved.length})` : ''}`]] as [View, string][]).map(([id, name]) =>
      <button key={id} type="button" aria-pressed={view === id} onClick={() => { setView(id); setNotice({ text: '', bad: false }); }} className={`gov-btn min-h-11 ${view === id ? 'gov-btn-primary' : 'gov-btn-secondary'}`}>{name}</button>)}</div>
    {notice.text && <p role={notice.bad ? 'alert' : 'status'} className={`rounded-md p-3 font-semibold ${notice.bad ? 'bg-red-50 text-red-900' : 'bg-gov-green-soft'}`}>{notice.text}</p>}

    {view !== 'saved' && <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {view !== 'past' && select('Season', season, setSeason, [[current, `${getShortSeasonName(current)}, now`], ...(next ? [[next, `${getShortSeasonName(next)}, next`] as [string, string]] : [])])}
      {view !== 'farm' && <>{select('Barangay', barangay, onBarangay, [['ALL', 'All 15 Barangays'], ...(barangay.startsWith('SECTOR:') ? [[barangay, barangay.endsWith('coastal') ? 'Coastal group' : 'Inland group'] as [string, string]] : []), ...BARANGAYS.map((item) => [item.name, getBarangayLabel(item.name, barangayProfiles)] as [string, string])])}
        {view === 'all' && select('Farms to count', planted ? 'planted' : 'all', (value) => setPlanted(value === 'planted'), [['planted', 'Planted this season'], ['all', 'All, as if every farm is planted']])}
        <details className="sm:col-span-2 lg:col-span-3" open={!!(variety || water || land || stage) || undefined}><summary className="cursor-pointer font-semibold text-gov-green">More filters</summary>
          <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{select('Rice variety', variety, setVariety, [['', 'All varieties'], ...varieties.map((key) => [key, varietyName(key)] as [string, string])])}
            {select('Water supply', water, setWater, [['', 'All fields'], ['irrigated', 'Irrigated'], ['rainfed', 'Rainfed'], ['upland', 'Upland']])}{select('Barangay type', land, setLand, [['', 'All types'], ...['Coastal', 'Upland', 'Lowland', 'Not classified'].map((name) => [name, name] as [string, string])])}
            {view === 'all' && select('Crop stage', stage, setStage, [['', 'All stages'], ...STAGES.map(([id, text]) => [id, text[0]] as [string, string])])}</div></details></>}
    </div>}

    {view === 'all' && <>
      <div className="grid gap-4 rounded-lg bg-gov-green-soft p-4 sm:p-5 lg:grid-cols-[3fr_2fr]"><div><h3 className="font-semibold">Estimated harvest, {getShortSeasonName(season)}</h3>
        {counted ? <><p className="mt-1 text-4xl font-bold tabular-nums">{num(forecast.typical)} MT</p><p className="mt-1 text-lg font-semibold tabular-nums">about {whole(sacksOf(forecast.typical, sackKg))} sacks of {sackKg} kg</p>
          <p className="mt-1">Likely between {num(forecast.low)} and {num(forecast.high)} MT.</p></> : <p className="mt-2 text-lg font-bold">{NOT_ENOUGH}</p>}
        {forecast.harvested.farms > 0 && <p className="mt-1">{many(forecast.harvested.farms, 'farm')} already harvested {num(forecast.harvested.mt)} MT this season. That is not in the estimate.</p>}</div>
        <div><p><strong>{many(counted, 'farm')} counted</strong>, {num(forecast.area)} ha</p><p><strong>{many(left, 'farm')} left out</strong> of {scope.length}</p>
          {left > 0 && <details className="mt-1"><summary className="cursor-pointer font-semibold text-gov-green">Why were they left out?</summary><ul className="mt-2 space-y-1">{forecast.excluded.map((row) => <li key={row.reason}><strong className="tabular-nums">{row.farms.length}</strong> {row.reason}{/large|GPS|checking/.test(row.reason) && <span className="block text-gov-muted">{row.farms.slice(0, 5).map((item) => item.raiserName).join('; ')}{row.farms.length > 5 ? ` and ${row.farms.length - 5} more` : ''}</span>}</li>)}</ul></details>}
          <label className="mt-3 flex cursor-pointer items-start gap-2"><input type="checkbox" className="mt-1 h-4 w-4 accent-emerald-800" checked={unverified} onChange={(event) => setUnverified(event.target.checked)} />Also count farms the office has not verified yet</label></div></div>
      <div className="grid gap-5 lg:grid-cols-2">
        <div className={box}><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="text-base font-bold">Estimated harvest by barangay</h3>{Unit}</div>
          <Bars label="Estimated harvest by barangay" empty={NOT_ENOUGH} rows={[...new Set(forecast.rows.map((row) => row.parcel.barangay))].map((name) => { const rows = forecast.rows.filter((row) => row.parcel.barangay === name), mt = rows.reduce((sum, row) => sum + row.area * row.estimate.yield, 0); return { name: getBarangayLabel(name, barangayProfiles), value: mt, text: amount(mt), note: many(rows.length, 'farm') }; }).sort((a, b) => b.value - a.value)} /></div>
        <div className={box}><h3 className="mb-3 text-base font-bold">Pests and diseases reported in 12 months</h3>
          <Bars label="Pest and disease reports" empty="No report here. Record pests in Crop Advisor or in the harvest log." rows={[...new Set(pests.map((row) => row.name))].map((name) => { const rows = pests.filter((row) => row.name === name); return { name, value: rows.length, text: many(rows.length, 'report'), note: `${rows.filter((row) => row.checked).length} confirmed. ${[...new Set(rows.map((row) => row.barangay))].slice(0, 4).join(', ')}` }; }).sort((a, b) => b.value - a.value).slice(0, 8)} /></div></div>
      <div className={box}><h3 className="text-base font-bold">Seed and fertilizer for each kind of field</h3><div className="mt-2 overflow-x-auto"><table aria-label="Recommended seed and fertilizer" className="w-full min-w-[640px] text-left"><thead><tr className="border-b border-gov-line">{['Field', 'Recommended seed', 'Fertilizer due now'].map((name) => <th key={name} scope="col" className="py-2 pr-4">{name}</th>)}</tr></thead>
        <tbody>{fields.map((row) => <tr key={row.name} className="border-b border-gov-line align-top last:border-0"><td className="py-3 pr-4 font-semibold">{row.name}<span className="block font-normal text-gov-muted">{many(row.farms, 'farm')}</span></td><td className="max-w-md py-3 pr-4"><strong>{row.seed.name || 'Ask the officer'}</strong>{row.seed.name && <span className="text-gov-muted">, from {row.seed.basis}</span>}<span className="block">{row.seed.reason}</span>{row.seed.caution && <span className="block text-amber-900">{row.seed.caution}</span>}</td>
          <td className="py-3">{row.due.length ? row.due.map(([what, farms]) => <span key={what} className="block"><strong>{what}</strong>, {many(farms, 'farm')}</span>) : 'No standing crop is at a fertilizer stage.'}</td></tr>)}</tbody></table></div>
        <p className="mt-2 text-gov-muted">References: <Ref to="seed" />, <Ref to="fertilizer" />. Amounts are given for one farm at a time in Check one farm.</p></div>
      <div className={box}><h3 className="text-base font-bold">Summary</h3><div className="mt-3 grid gap-5 md:grid-cols-2 xl:grid-cols-3"><Lines title="Recorded facts" items={recorded} /><Lines title="Calculated estimate" items={estimated} /><Lines title="Recommendations to review" items={advised} /><Lines title="Farms not counted" items={missing} /><Lines title="What the office can do" items={actions} /></div>
        {aiReady && <div className="mt-4 border-t border-gov-line pt-4"><button type="button" className="gov-btn gov-btn-secondary" disabled={!!busy} onClick={() => void run('summary', async () => { setSummary(await writeSummary([...recorded.map((line) => 'Recorded: ' + line), ...estimated.map((line) => 'Calculated: ' + line), ...advised.map((line) => 'Recommended: ' + line), ...missing.map((line) => 'Not counted: ' + line), ...actions.map((line) => 'To do: ' + line)].slice(0, 60).map((line) => line.slice(0, 600)))); return 'Summary written.'; })}>{busy === 'summary' ? 'Writing…' : 'Write this as a paragraph with AI'}</button>
          {summary && <div className="mt-3 max-w-3xl whitespace-pre-line rounded-md bg-gov-canvas p-4"><strong className="block">Written by AI from the figures above. Check it before using it.</strong>{summary}</div>}</div>}</div>
    </>}

    {view === 'farm' && (!analysis ? <div className="max-w-xl"><label className="block font-semibold">Type the farmer’s name<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} className={field} /></label>
      {search.trim() && <ul aria-label="Farms to analyze" className="mt-2 divide-y divide-gov-line rounded-lg border border-gov-line">{found.slice(0, 6).map((item) => <li key={item.tagNumber}><button type="button" onClick={() => { setTag(item.tagNumber); setSearch(''); setNotice({ text: '', bad: false }); }} className="w-full cursor-pointer px-3 py-2.5 text-left hover:bg-gov-green-soft"><strong>{item.raiserName}</strong>, {farmLabel(item)}, {item.barangay}, {num(areaOf(item))} ha</button></li>)}{!found.length && <li className="p-3">No farm matches this name.</li>}</ul>}</div> :
      <OneFarm analysis={analysis} sackKg={sackKg} tested={tested} stock={stock} busy={busy} onSave={() => void save()} onChange={() => { setTag(''); setNotice({ text: '', bad: false }); }} saved={saved?.find((row) => row.parcel_id === tag && matchesSeasonFilter(row.season, season))} canSave={!kept || currentUser?.role === 'Central Admin'}
        compare={<Scenarios analysis={analysis} history={history} sackKg={sackKg} varieties={varieties} />}
        assistance={<Assistance analysis={analysis} parcels={parcels} programs={subsidyPrograms} stock={stock} aid={{ log, history: subsidyHistory, claims: subsidyClaims }} approved={!!saved?.some((row) => row.parcel_id === tag && row.status === 'Approved' && matchesSeasonFilter(row.season, season))} onNavigate={onNavigate} onGive={onGive} />} />)}

    {view === 'past' && <><div className="grid gap-5 lg:grid-cols-2">
      <div className={box}><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="text-base font-bold">Harvest by season</h3>{Unit}</div><Bars label="Harvest by season" empty="No completed harvest matches." rows={seasonBars.slice(-8).map((row) => ({ name: row.name, value: row.volume, text: amount(row.volume), note: `${many(row.harvests, 'harvest')}, ${many(row.losses, 'damaged crop')}` }))} /></div>
      <div className={box}><h3 className="mb-3 text-base font-bold">Yield trend, MT per hectare</h3><Trend rows={seasonBars} /></div>
      <div className={box}>{select('Compare yield by', compare, (value) => setCompare(value as Compare), COMPARE)}<div className="mt-4"><Bars label="Yield comparison" empty="No completed harvest matches." rows={groupHarvests(past, compare).slice(0, 15).map((row) => ({ name: row.name[0].toUpperCase() + row.name.slice(1), value: row.yield, text: row.harvests ? `${num(row.yield)} MT/ha` : 'No completed harvest', note: `${many(row.farms, 'farm')}, ${many(row.growers, 'grower')}, ${many(row.harvests, 'harvest')}. ${many(row.losses, 'crop')} damaged${row.harvests < MIN_HARVESTS || row.growers < MIN_GROWERS ? '. Too few to rely on' : ''}` }))} /></div>
        {compare === 'product' && <p className="mt-3 text-gov-muted">A difference here does not prove the fertilizer caused it. Soil, water and variety also differ.</p>}</div>
      <div className={box}><h3 className="mb-3 text-base font-bold">Actual and predicted yield</h3><Accuracy tested={tested} /></div></div>
      <div className={box}><h3 className="text-base font-bold">Harvest records to correct ({history.problems.length})</h3><p className="mt-1">These are not used until they are corrected in Rice Farm Records.</p>
        {history.problems.length > 0 && <ul className="mt-2 divide-y divide-gov-line">{history.problems.slice(0, 20).map((row, index) => <li key={index} className="flex flex-wrap justify-between gap-x-4 py-2"><span><strong>{row.parcel.raiserName}</strong>, {row.parcel.barangay}, {getShortSeasonName(row.season) || 'no season'}</span><span>{row.reason}</span></li>)}</ul>}{history.problems.length > 20 && <p className="mt-2 text-gov-muted">Showing 20.</p>}</div></>}

    {view === 'saved' && <SavedList rows={saved} ready={ready} parcels={parcels} onReview={(id, status, note) => run('review', async () => { await reviewAnalysis(id, status, note); await refresh(); return status === 'Approved' ? 'Approved. It now appears in Seed & Fertilizer, Programs. Nothing was given out.' : 'Decision saved.'; })} busy={!!busy} />}
  </section>;
}

function OneFarm({ analysis, sackKg, tested, stock, busy, onSave, onChange, saved, canSave, compare, assistance }: { analysis: FarmAnalysis; sackKg: number; tested: Tested; stock: StockItem[]; busy: string; onSave: () => void; onChange: () => void; saved?: SavedAnalysis; canSave: boolean; compare: ReactNode; assistance: ReactNode }) {
  const { parcel, estimate, area, seed, fertilizer, pests, own } = analysis, made = estimate && harvestFrom(area, estimate.yield, sackKg), best = seed.compared.pick;
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gov-line pb-4"><p><strong className="block text-lg">{parcel.raiserName}</strong>{farmLabel(parcel)}, {parcel.barangay} ({analysis.land.toLowerCase()} barangay), {analysis.water || 'water supply not recorded'}, {num(area)} ha. {analysis.stage}.</p><button type="button" className="gov-btn gov-btn-secondary" onClick={onChange}>Change farm</button></div>
    <div className="grid gap-5 lg:grid-cols-2">
      <div className="rounded-lg bg-gov-green-soft p-4 sm:p-5"><h3 className="font-semibold">Estimated harvest, {getShortSeasonName(analysis.season)}</h3>
        {analysis.finished && <p className="mt-1 font-semibold">This crop is finished: {analysis.finished}. The figure below is what similar farms harvest.</p>}
        {made && estimate ? <><p className="mt-1 text-4xl font-bold tabular-nums">{num(made.mt)} MT</p><p className="text-lg font-semibold tabular-nums">{whole(made.kg)} kg, about {whole(made.sacks)} sacks of {sackKg} kg</p>
          <table className="mt-3 w-full max-w-sm text-left tabular-nums"><thead><tr><th scope="col">Estimate</th><th scope="col">MT/ha</th><th scope="col">MT</th><th scope="col">Sacks</th></tr></thead><tbody>{([['Low', estimate.low], ['Typical', estimate.yield], ['High', estimate.high]] as const).map(([name, value]) => <tr key={name} className="border-t border-gov-line-strong"><th scope="row" className="py-1.5 font-semibold">{name}</th><td>{num(value)}</td><td>{num(area * value)}</td><td>{whole(sacksOf(area * value, sackKg))}</td></tr>)}</tbody></table>
        </> : <p className="mt-2 text-lg font-bold">{NOT_ENOUGH}</p>}
        <p className="mt-3">Expected harvest date: <strong>{dayText(analysis.harvestDate || '') || 'needs a planting date'}</strong></p></div>
      <div className={box}><h3 className="text-base font-bold">How this was computed</h3>{estimate && made ? <div className="mt-2 space-y-2"><p>{num(estimate.volume)} MT ÷ {num(estimate.area)} ha = <strong>{num(estimate.yield)} MT/ha</strong>. Then {num(area)} ha × {num(estimate.yield)} = <strong>{num(made.mt)} MT</strong>.</p>
        <p>Records used: {many(estimate.harvests, 'completed harvest')} from {many(estimate.growers, 'grower')} on {many(estimate.farms, 'farm')} ({estimate.scope}).</p><p>Data: <strong>{estimate.level}</strong>. {estimate.level === 'Limited' ? 'Treat it as a rough guide.' : ''} Low and high are the lower and upper quarter of those harvests.</p>
        {estimate.losses > 0 && <p>{estimate.losses} of {estimate.losses + estimate.harvests} similar crops were damaged. Counting them as zero, the typical yield would be {num(estimate.yield * (1 - estimate.lossRate))} MT/ha.</p>}{tested.error !== null && <p>On past harvests the method was off by {num(tested.error)} MT/ha on average.</p>}</div> : <p className="mt-2">It needs at least {MIN_HARVESTS} completed harvests from {MIN_GROWERS} growers in the same season and the same kind of field.</p>}
        <p className="mt-2">{own.harvests ? `This farm’s own record: ${num(own.yield)} MT/ha from ${many(own.harvests, `${analysis.kind.toLowerCase()} season harvest`)}.` : `This farm has no usable ${analysis.kind.toLowerCase()} season harvest yet.`}</p></div></div>
    <div className="grid gap-5 lg:grid-cols-3">
      <div className={box}><h3 className="mb-3 text-base font-bold">Seed</h3><Facts rows={[['Recommended', seed.name ? `${seed.name} (${seed.type})` : 'Ask the officer'], ['Season and field', `${analysis.kind} season, ${analysis.water || 'not recorded'}`], ...(best ? [['Recorded yield', `${num(best.yield)} MT/ha from ${many(best.harvests, 'harvest')}`], ['Expected on this farm', `${num(area * best.low)} to ${num(area * best.high)} MT`]] as [string, string][] : []), ...(seed.registered ? [['Registration', seed.registered]] as [string, string][] : []), ['At the office', stockFor(seed.name, stock, 'Seed') ? 'In stock' : 'Not in the stock list']]} />
        <p className="mt-3">{seed.reason}</p>{seed.caution && <p className="mt-1 font-semibold text-amber-900">{seed.caution}</p>}<p className="mt-2"><Ref to="seed" /></p></div>
      <div className={box}><h3 className="mb-3 text-base font-bold">Fertilizer</h3><Facts rows={[['Next', fertilizer.product], ...(fertilizer.quantity ? [['Amount', fertilizer.quantity]] as [string, string][] : []), ['When to apply', fertilizer.conditions], ['Already applied', fertilizer.given]]} />
        <details className="mt-3"><summary className="cursor-pointer font-semibold text-gov-green">Schedule and reason</summary><ul className="mt-2 list-disc space-y-1 pl-5">{fertilizer.schedule.map((line) => <li key={line}>{line}</li>)}</ul><p className="mt-2">{fertilizer.reason}</p><p className="mt-2">{fertilizer.benefit}</p></details><p className="mt-2"><Ref to="fertilizer" /></p></div>
      <div className={box}><h3 className="mb-3 text-base font-bold">Pests</h3>{pests.length ? pests.map((pest) => <div key={pest.name} className="mb-3 border-b border-gov-line pb-3"><p className="font-bold">{pest.name}</p><p className="text-gov-muted">{pest.confirmed ? 'Confirmed or logged by staff' : 'Not yet checked in the field'}. Severity: {pest.severity}.</p><p className="mt-1"><strong>Now, without chemicals:</strong> {pest.now}</p><p className="mt-1"><strong>Prevent:</strong> {pest.prevent}</p></div>) : <p>No pest is reported on this farm.{analysis.nearby.length ? ` Nearby: ${[...new Set(analysis.nearby.map((row) => row.name))].slice(0, 3).join(', ')}.` : ''} Keep checking the field and clear weeds on the dikes.</p>}
        <Facts rows={[['Earlier spraying', analysis.sprayed], ...(pests.length ? [['Weather for spraying', analysis.spray]] as [string, string][] : [])]} />
        <p className="mt-3"><strong>No product is listed here.</strong> The officer confirms the pest, then checks the product, its active ingredient and the label with the <Ref to="pest" />. Follow the label, wear gloves, a mask and long sleeves, and keep people and animals away.</p></div></div>
    <div className="grid gap-5 lg:grid-cols-2"><div className={box}><Lines title="What may lower the harvest" items={analysis.risks} /></div><div className={box}><Lines title="Missing information" items={analysis.missing} /></div></div>
    <details className={box}><summary className="cursor-pointer text-base font-bold text-gov-green">Compare Recommendations</summary>{compare}</details>
    <details className={box}><summary className="cursor-pointer text-base font-bold text-gov-green">Assistance for this farmer</summary>{assistance}</details>
    <div className="flex flex-wrap items-center gap-4"><button type="button" className="gov-btn gov-btn-primary min-h-11" disabled={!!busy || !canSave} onClick={onSave}>{busy === 'save' ? 'Saving…' : 'Save for review'}</button>
      <p>{!canSave ? 'Only the administrator can save an analysis.' : saved ? <>Last saved {dayText(releaseDate(saved.created_at))}: <strong>{statusName[saved.status]}</strong></> : <>Prediction status: <strong>not saved yet</strong></>}</p></div>
  </div>;
}

function Scenarios({ analysis, history, sackKg, varieties }: { analysis: FarmAnalysis; history: ReturnType<typeof readHistory>; sackKg: number; varieties: string[] }) {
  const [rows, setRows] = useState([{ seed: varietyKey(analysis.seed.name) || varieties[0] || '', plan: '' }, { seed: analysis.variety || varieties[0] || '', plan: '' }]);
  const put = (index: number, change: Partial<typeof rows[number]>) => setRows((old) => old.map((row, at) => at === index ? { ...row, ...change } : row));
  const base = { kind: analysis.kind, water: analysis.water, barangay: analysis.parcel.barangay };
  const seeds = [...new Set([...varieties, ...rows.map((row) => row.seed)])].filter(Boolean);
  return <div className="mt-3 space-y-3"><p>Pick a seed and a fertilizer plan for the same farm.</p><div className="overflow-x-auto"><table aria-label="Compared recommendations" className="w-full min-w-[900px] text-left"><thead><tr className="border-b border-gov-line">{['Seed', 'Fertilizer plan', 'Season', 'MT/ha', 'Harvest', 'Records', 'What to know'].map((name) => <th key={name} scope="col" className="py-2 pr-3">{name}</th>)}</tr></thead>
    <tbody>{rows.map((row, index) => {
      const own = compareVarieties(history, base).rows.find((item) => item.key === row.seed && item.usable), withPlan = row.plan ? estimateYield(history, { ...base, variety: row.seed, product: row.plan }) : null;
      const plain = estimateYield(history, { ...base, variety: row.seed }), exact = withPlan?.sameVariety ? withPlan : null, seen = exact || (plain?.sameVariety ? plain : null), blocked = areaProblem(analysis.parcel);
      const notes = [!seen ? `${NOT_ENOUGH} This seed has too few records under these conditions.` : '', row.plan && !exact ? 'Too few harvests record this fertilizer, so the system cannot reliably estimate any added yield from it.' : exact ? 'From harvests that recorded this fertilizer. It does not prove the fertilizer caused the yield.' : '', blocked, own && own.losses ? `${own.losses} crops of this seed were damaged.` : ''].filter(Boolean);
      return <tr key={index} className="border-b border-gov-line align-top"><td className="py-3 pr-3"><select aria-label={`Seed ${index + 1}`} value={row.seed} onChange={(event) => put(index, { seed: event.target.value })} className={field}>{seeds.map((key) => <option key={key} value={key}>{varietyName(key)}</option>)}</select></td>
        <td className="py-3 pr-3"><select aria-label={`Fertilizer plan ${index + 1}`} value={row.plan} onChange={(event) => put(index, { plan: event.target.value })} className={field}><option value="">Usual farmer practice</option>{PRODUCTS.map((name) => <option key={name}>{name}</option>)}</select></td><td className="py-3 pr-3">{analysis.kind}</td><td className="py-3 pr-3 tabular-nums">{seen ? num(seen.yield) : 'None'}</td>
        <td className="py-3 pr-3 tabular-nums">{seen && !blocked ? <>{num(analysis.area * seen.yield)} MT<span className="block">{whole(sacksOf(analysis.area * seen.yield, sackKg))} sacks</span></> : 'None'}</td><td className="py-3 pr-3">{seen ? `${many(seen.harvests, 'harvest')}, ${many(seen.growers, 'grower')}` : 'Too few'}</td><td className="max-w-xs py-3">{notes.join(' ') || 'Similar farms, not a guarantee.'}</td></tr>; })}</tbody></table></div>
    {rows.length < 4 && <button type="button" className="gov-btn gov-btn-secondary" onClick={() => setRows((old) => [...old, { seed: varieties[0] || '', plan: '' }])}>Add another</button>}</div>;
}

type Aid = { log: DistributionEntry[]; history: ReturnType<typeof useApp>['subsidyHistory']; claims: ReturnType<typeof useApp>['subsidyClaims'] };
function Assistance({ analysis, parcels, programs, stock, aid, approved, onNavigate, onGive }: { analysis: FarmAnalysis; parcels: FarmParcel[]; programs: ReturnType<typeof useApp>['subsidyPrograms']; stock: StockItem[]; aid: Aid; approved: boolean; onNavigate: (tab: PortalTab) => void; onGive: (parcel: FarmParcel) => void }) {
  const { parcel } = analysis;
  const open = programs.filter((program) => program.status === 'Active' && program.category !== 'Cash / Voucher' && (program.targetBarangay === 'All Barangays' || program.targetBarangay === parcel.barangay));
  const ranks = useMemo(() => {
    const byTag = new Map(parcels.map((item) => [item.tagNumber, farmerKey(item)])), logged = new Set(aid.history.map((entry) => entry.id));
    const list = [...aid.log.map((entry) => ({ tag: entry.parcel_id || '', category: entry.category === 'Seed' ? 'Seedlings / Seeds' : entry.category, date: releaseDate(entry.recorded_at), programId: entry.program_id })), ...aid.history.map((entry) => ({ tag: entry.parcelTag, category: entry.inputType as string, date: entry.dateGiven || '', programId: entry.programId })),
      ...aid.claims.filter((claim) => claim.claimed && !logged.has(`hist::${claim.id}`)).map((claim) => ({ tag: claim.parcelTag, category: (claim.inputType || 'Seedlings / Seeds') as string, date: claim.claimedAt || '', programId: claim.programId }))].flatMap(({ tag, ...entry }) => byTag.has(tag) ? [{ farmer: byTag.get(tag)!, ...entry }] : []);
    return open.map((program) => { const rows = rankBeneficiaries({ parcels, program, aid: list }), waiting = rows.filter((row) => row.status === 'Waiting'); return { program, row: rows.find((row) => row.key === farmerKey(parcel)), place: waiting.findIndex((row) => row.key === farmerKey(parcel)) + 1, of: waiting.length }; });
  }, [parcels, programs, aid.log, aid.history, aid.claims, parcel.tagNumber]);
  const items = [[analysis.seed.name, 'Seed'], [analysis.fertilizer.product, 'Fertilizer']] as const;
  return <div className="mt-3 space-y-4"><div className="grid gap-4 md:grid-cols-2"><div><h4 className="font-bold">Recommended and in stock</h4><ul className="mt-1 space-y-1">{items.map(([name, category]) => <li key={category}>{category}: <strong>{name || 'Ask the officer'}</strong>. {stockFor(name, stock, category) ? 'In stock.' : 'Not in the stock list.'}</li>)}</ul></div>
    <div><h4 className="font-bold">Turn in the open programs</h4>{ranks.length ? <ul className="mt-1 space-y-2">{ranks.map(({ program, row, place, of }) => <li key={program.id}><strong>{program.title}</strong>: {!row ? 'Not covered.' : row.status === 'Received' ? 'Already received. Cannot receive again.' : row.status === 'Check first' ? row.hold : `${place} of ${of} waiting. ${row.reasons.join('. ')}.`}</li>)}</ul> : <p className="mt-1">No open seed or fertilizer program covers this barangay.</p>}</div></div>
    <p>The turn depends on need only. The estimated harvest never moves a farmer up or down.</p>
    <div className="flex flex-wrap items-center gap-2"><button type="button" className="gov-btn gov-btn-primary" disabled={!approved} onClick={() => onGive(parcel)}>Record a release</button><button type="button" className="gov-btn gov-btn-secondary" onClick={() => onNavigate('aid_priority')}>See who should receive first</button><button type="button" className="gov-btn gov-btn-secondary" onClick={() => onNavigate('aid_programs')}>Open programs</button><button type="button" className="gov-btn gov-btn-secondary" onClick={() => onNavigate('aid_stock')}>Stock</button></div>
    {!approved && <p>Save this analysis and approve it before recording a release from here.</p>}</div>;
}

function SavedList({ rows, ready, parcels, onReview, busy }: { rows: SavedAnalysis[] | null; ready: boolean; parcels: FarmParcel[]; onReview: (id: string, status: SavedAnalysis['status'], note: string) => Promise<void>; busy: boolean }) {
  const [query, setQuery] = useState(''), [open, setOpen] = useState('');
  if (!ready) return <p role="status">Loading saved analyses…</p>;
  if (!rows) return <p className="rounded-md bg-amber-50 p-4 text-amber-950">The saved analyses could not be loaded. Check the internet, then open this page again.</p>;
  const shown = rows.filter((row) => matchesWords(`${row.farmer_name} ${row.barangay} ${row.season} ${row.status} ${row.seed}`, query));
  const done = rows.flatMap((row) => { const result = outcome(row, parcels); return result && !result.damaged && result.error !== null ? [Math.abs(result.error)] : []; });
  const csv = () => saveCsv('silago-crop-analyses', [['Analysis ID', 'Farmer ID', 'Farm ID', 'Farmer', 'Barangay', 'Season', 'Date', 'Records used', 'Seed', 'Fertilizer', 'Pest management', 'Estimated MT', 'Low MT', 'High MT', 'Sacks', 'Sack kg', 'Limits', 'Status', 'Officer note', 'Reviewed by', 'Actual MT', 'Difference MT'],
    ...shown.map((row) => { const result = outcome(row, parcels); return [row.id, row.farmer_id, row.parcel_id, row.farmer_name, row.barangay, row.season, releaseDate(row.created_at), row.records_used, row.seed, row.fertilizer, row.pest, row.estimated_mt ?? '', row.low_mt ?? '', row.high_mt ?? '', row.sacks ?? '', row.sack_kg, row.limitations, statusName[row.status], row.review_note, row.reviewed_by || '', result?.actual ?? '', result?.error === undefined || result.error === null ? '' : num(result.error)]; })]);
  return <div className="space-y-4"><div className="flex flex-wrap items-end justify-between gap-3"><label className="w-full max-w-sm font-semibold">Find an analysis<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} className={field} /></label><button type="button" className="gov-btn gov-btn-secondary" disabled={!shown.length} onClick={csv}><Download className="h-4 w-4" /> Export CSV</button></div>
    {done.length > 0 && <p>{many(done.length, 'saved estimate has', 'saved estimates have')} a final harvest. The average difference is {num(done.reduce((sum, value) => sum + value, 0) / done.length)} MT per farm.</p>}
    {!shown.length ? <p>{rows.length ? 'Nothing matches this search.' : 'Nothing saved yet. Open Check one farm, then click Save for review.'}</p> : <div className="overflow-x-auto"><table aria-label="Saved analyses" className="w-full min-w-[860px] text-left"><thead><tr className="border-b border-gov-line">{['Farmer', 'Estimate', 'Recommended', 'Final harvest', 'Status', ''].map((name) => <th key={name} scope="col" className="py-2 pr-3">{name || <span className="sr-only">Action</span>}</th>)}</tr></thead><tbody>{shown.slice(0, 100).flatMap((row) => {
      const result = outcome(row, parcels);
      return [<tr key={row.id} className="border-b border-gov-line align-top"><td className="py-3 pr-3"><strong>{row.farmer_name}</strong><span className="block text-gov-muted">{row.barangay}, {row.season}. Saved {dayText(releaseDate(row.created_at))} by {row.created_name}</span></td><td className="py-3 pr-3 tabular-nums">{row.estimated_mt === null ? 'Not enough data' : <>{num(Number(row.estimated_mt))} MT<span className="block">{whole(Number(row.sacks))} sacks</span></>}<span className="block text-gov-muted">{many(row.records_used, 'record')}</span></td>
        <td className="max-w-xs py-3 pr-3">{row.seed || 'Seed: ask the officer'}<span className="block text-gov-muted">{row.fertilizer}</span></td><td className="py-3 pr-3 tabular-nums">{!result ? 'Not harvested yet' : result.damaged ? 'Crop damaged' : <>{num(result.actual)} MT{result.error !== null && <span className="block text-gov-muted">{result.error >= 0 ? '+' : ''}{num(result.error)} MT from the estimate</span>}</>}</td>
        <td className="py-3 pr-3"><strong>{statusName[row.status]}</strong>{row.reviewed_by && <span className="block text-gov-muted">by {row.reviewed_by}</span>}{row.review_note && <span className="block">{row.review_note}</span>}</td><td className="py-3 text-right"><button type="button" aria-expanded={open === row.id} aria-label={`Review ${row.farmer_name}`} className="gov-btn gov-btn-secondary" onClick={() => setOpen(open === row.id ? '' : row.id)}>Review</button></td></tr>,
        ...(open === row.id ? [<tr key={row.id + 'review'}><td colSpan={6} className="bg-gov-canvas p-4"><form onSubmit={(event: FormEvent<HTMLFormElement>) => { event.preventDefault(); const data = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter); void onReview(row.id, data.get('status') as SavedAnalysis['status'], String(data.get('note') || '').trim()).then(() => setOpen('')); }}>
          {row.pest && <p><strong>Pests:</strong> {row.pest}</p>}<p><strong>Limits:</strong> {row.limitations}</p><label className="mt-3 block font-semibold">Officer’s note<textarea name="note" rows={2} maxLength={1000} defaultValue={row.review_note} className={field} /></label><p className="mt-1 text-gov-muted">If a pesticide is needed, write the FPA registered product, active ingredient and label number that you checked.</p>
          <div className="mt-3 flex flex-wrap gap-2"><button name="status" value="Approved" disabled={busy} className="gov-btn gov-btn-primary">Approve</button><button name="status" value="Not approved" disabled={busy} className="gov-btn gov-btn-danger">Do not approve</button></div></form></td></tr>] : [])]; })}</tbody></table></div>}</div>;
}

/** Approved recommendations on the Assistance Programs page, waiting for someone to record a release. */
export function ApprovedAdvice({ parcels, onGive }: { parcels: FarmParcel[]; onGive: (tag: string) => void }) {
  const [rows, setRows] = useState<SavedAnalysis[]>([]);
  useEffect(() => { let active = true; Promise.all([loadAnalyses(), loadDistribution(true).catch(() => [] as DistributionEntry[])]).then(([list, log]) => { if (active) setRows(list.rows.filter((row, index, all) => row.status === 'Approved' && all.findIndex((item) => item.status === 'Approved' && item.farmer_id === row.farmer_id) === index && !log.some((entry) => entry.parcel_id === row.parcel_id && entry.recorded_at > (row.reviewed_at || row.created_at)))); }).catch(() => {}); return () => { active = false; }; }, []);
  const waiting = rows.filter((row) => parcels.some((parcel) => parcel.tagNumber === row.parcel_id && !parcel.isArchived));
  if (!waiting.length) return null;
  return <details className="rounded-lg border border-gov-line bg-white p-4 text-sm"><summary className="cursor-pointer text-base font-bold text-gov-green">Approved crop recommendations ({waiting.length})</summary><p className="mt-2">Suited to the farm. Being on this list does not give a farmer an earlier turn. Check Who to Prioritize first.</p>
    <ul className="mt-2 divide-y divide-gov-line">{waiting.slice(0, 20).map((row) => <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><span><strong>{row.farmer_name}</strong>, {row.barangay}<span className="block">{[row.seed, row.fertilizer].filter(Boolean).join('. ')}</span></span><button type="button" className="gov-btn gov-btn-secondary" aria-label={`Record a release for ${row.farmer_name}`} onClick={() => onGive(row.parcel_id)}>Record a release</button></li>)}</ul></details>;
}
