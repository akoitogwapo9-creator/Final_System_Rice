import { Fold } from '../components/Fold';
import { formatRegistryName } from '../data/registryPreferences';
import { SeasonProductionPanel } from '../components/SeasonProductionPanel';
import { CropAnalysis } from '../components/CropAnalysis';
import { StartHere } from '../components/StartHere';
import { LatestUpdates, OfficeTasks } from '../components/FieldActivity';
import { farmerKey } from '../data/officeRegistry';
import { hasFarmPoint } from '../data/landOverlap';
import { printOfficeDocument } from '../utils/officeDistribution';
import React, { useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { BARANGAYS, getBarangayLabel, getBarangayZone, getBarangayClassifications, getBarangayPublicSector, getPublicSectorLabel, matchBarangay } from '../data/barangays';
import { calculateCropGrowthStage, harvestInfo } from '../data/riceVarieties';
import { FarmParcel, Barangay, PortalTab } from '../types';
import { BarangayField } from '../components/BarangayField';
import { OfficeKpiStrip, OfficePanel } from '../components/OfficeFormPrimitives';
import {
  ArrowRight,
  CheckCircle2,
  Download,
  MapPin,
  MapPinned,
  Plus,
  Printer,
  Sprout,
  Users,
  Wheat
} from 'lucide-react';

interface DashboardViewProps {
  onNavigateToTab: (tab: PortalTab) => void;
  onSelectParcel: (parcel: FarmParcel) => void;
  onOpenAddParcel: () => void;
  onOpenCropPlanting?: () => void;
  onSelectBarangay: (barangay: Barangay) => void;
  onGive: (parcel: FarmParcel) => void;
}

type DashboardMetric = 'ecosystem' | 'barangay' | 'crop' | 'yield' | 'gps';
type ChartStyle = 'pie' | 'donut' | 'bar' | 'rank' | 'area' | 'line';
type Segment = { name: string; value: number; color: string; description: string };

const PALETTE = ['#059669', '#2563eb', '#9333ea', '#d97706', '#0d9488', '#be185d', '#4d7c0f', '#c2410c'];

const areaOf = (parcel: FarmParcel) => Number(parcel.areaHa || parcel.weightKg || 0);
const validGps = (parcel: FarmParcel) => hasFarmPoint(parcel);
const parseDate = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

function cropStage(parcel: FarmParcel) {
  if (parcel.plantingDate) {
    return calculateCropGrowthStage(parcel.plantingDate, parcel.variety || parcel.breed).stage;
  }
  return parcel.standingCropStage || parcel.healthStatus || '';
}

function getSegments(metric: DashboardMetric, parcels: FarmParcel[]): Segment[] {
  if (metric === 'barangay') {
    return BARANGAYS.map((barangay, index) => {
      const rows = parcels.filter((parcel) => matchBarangay(parcel.barangay, barangay.name));
      return {
        name: barangay.name,
        value: rows.length,
        color: PALETTE[index % PALETTE.length],
        description: `${rows.reduce((sum, parcel) => sum + areaOf(parcel), 0).toFixed(2)} ha mapped`
      };
    })
      .filter((segment) => segment.value > 0)
      .sort((a, b) => b.value - a.value);
  }
  if (metric === 'gps') {
    const mapped = parcels.filter(validGps).length;
    return [
      {
        name: 'GPS Verified',
        value: mapped,
        color: '#1b4332',
        description: 'Records with valid coordinates'
      },
      {
        name: 'Pending GPS Review',
        value: parcels.length - mapped,
        color: '#b45309',
        description: 'Records requiring coordinates'
      }
    ].filter((segment) => segment.value > 0);
  }
  if (metric === 'yield') {
    return BARANGAYS.map((barangay, index) => {
      const rows = parcels.filter((parcel) => matchBarangay(parcel.barangay, barangay.name));
      return {
        name: barangay.name,
        value: rows.reduce((sum, parcel) => sum + Number(parcel.targetYieldMt || 0), 0),
        color: PALETTE[index % PALETTE.length],
        description: `${rows.length} registered farm${rows.length === 1 ? '' : 's'}`
      };
    })
      .filter((segment) => segment.value > 0)
      .sort((a, b) => b.value - a.value);
  }
  if (metric === 'crop') {
    const groups = [
      { name: 'Vegetative', color: '#2563eb', description: 'Establishment and tillering' },
      { name: 'Reproductive', color: '#4f46e5', description: 'Panicle initiation through flowering' },
      { name: 'Ripening', color: '#b45309', description: 'Grain filling and harvest window' },
      { name: 'Fallow / Other', color: '#64748b', description: 'Fallow or other stage' }
    ];
    const classify = (parcel: FarmParcel) => {
      const stage = cropStage(parcel);
      if (/seedling|vegetative|tillering/i.test(stage)) return 'Vegetative';
      if (/reproductive|panicle|flowering/i.test(stage)) return 'Reproductive';
      if (/ripening|maturity|harvest/i.test(stage)) return 'Ripening';
      if (/fallow|other/i.test(stage)) return 'Fallow / Other';
      return '';
    };
    const result = groups.map((group) => ({
      name: group.name,
      value: parcels.filter((parcel) => classify(parcel) === group.name).length,
      color: group.color,
      description: group.description
    }));
    const recorded = result.reduce((sum, row) => sum + row.value, 0);
    const missing = Math.max(0, parcels.length - recorded);
    if (missing > 0) {
      result.push({
        name: 'Pending Crop Entry',
        value: missing,
        color: '#94a3b8',
        description: 'Planting record not yet assigned'
      });
    }
    return result.filter((segment) => segment.value > 0);
  }
  const categories = [
    { name: 'Irrigated Lowland', color: '#059669', description: 'Irrigation-supported rice farms' },
    { name: 'Hybrid Rice', color: '#9333ea', description: 'Hybrid seed production' },
    { name: 'Upland Rice', color: '#d97706', description: 'Upland agro-ecosystem' },
    { name: 'Rainfed Lowland', color: '#2563eb', description: 'Rainfed rice production' }
  ];
  const classify = (parcel: FarmParcel) => {
    const profile = `${parcel.purpose || ''} ${parcel.ecosystem || ''} ${parcel.seedType || ''}`;
    if (/hybrid/i.test(profile)) return 'Hybrid Rice';
    if (/upland/i.test(profile)) return 'Upland Rice';
    if (/irrigat|nia|communal/i.test(profile)) return 'Irrigated Lowland';
    return 'Rainfed Lowland';
  };
  return categories
    .map((category) => ({
      name: category.name,
      value: parcels.filter((parcel) => classify(parcel) === category.name).length,
      color: category.color,
      description: category.description
    }))
    .filter((segment) => segment.value > 0);
}

/**
 * Formal Municipal Agriculture Office executive dashboard for monitoring
 * farmer registration, rice area, GPS coverage, and upcoming harvests.
 */
export const DashboardView: React.FC<DashboardViewProps> = ({
  onNavigateToTab,
  onSelectParcel,
  onOpenAddParcel,
  onOpenCropPlanting,
  onSelectBarangay,
  onGive
}) => {
  const { parcels, lftAccounts, permissions, barangayProfiles, registryPreferences, landingPageConfig, subsidyPrograms } = useApp();
  const [selectedBarangay, setSelectedBarangay] = useState('ALL');
  const [metric, setMetric] = useState<DashboardMetric>('ecosystem');
  const [chartStyle, setChartStyle] = useState<ChartStyle>('pie');

  const visibleParcels = useMemo(
    () =>
      selectedBarangay === 'ALL'
        ? parcels
        : selectedBarangay.startsWith('SECTOR:')
        ? parcels.filter((parcel) => getBarangayPublicSector(parcel.barangay, barangayProfiles) === selectedBarangay.slice(7))
        : parcels.filter((parcel) => matchBarangay(parcel.barangay, selectedBarangay)),
    [parcels, selectedBarangay, barangayProfiles]
  );

  const segments = useMemo(() => getSegments(metric, visibleParcels), [metric, visibleParcels]);
  const segmentTotal = segments.reduce((sum, segment) => sum + segment.value, 0);
  const totalArea = visibleParcels.reduce((sum, parcel) => sum + areaOf(parcel), 0);
  const totalYield = visibleParcels.reduce((sum, parcel) => sum + Number(parcel.targetYieldMt || 0), 0);
  const mappedCount = visibleParcels.filter(validGps).length;
  const farmerCount = new Set(visibleParcels.map(farmerKey)).size;
  const today = new Date();
  const todayCount = visibleParcels.filter((parcel) => {
    const date = parseDate(parcel.registrationDate);
    return date?.toDateString() === today.toDateString();
  }).length;
  const activeLfts = lftAccounts.filter(
    (account) => !account.status || account.status.toLowerCase().includes('active')
  ).length;

  const barangayStats = BARANGAYS.map((barangay) => {
    const rows = visibleParcels.filter((parcel) => matchBarangay(parcel.barangay, barangay.name));
    return {
      barangay,
      count: rows.length,
      area: rows.reduce((sum, parcel) => sum + areaOf(parcel), 0)
    };
  })
    .filter((row) => row.count > 0)
    .sort((a, b) => b.count - a.count || b.area - a.area);

  // Every barangay keeps its plant, whatever filter is on.
  const plants = useMemo(() => BARANGAYS.map((barangay) => {
    const rows = parcels.filter((parcel) => !parcel.isArchived && matchBarangay(parcel.barangay, barangay.name));
    return { name: barangay.name, label: getBarangayLabel(barangay.name, barangayProfiles), farms: rows.length,
      area: rows.reduce((sum, parcel) => sum + areaOf(parcel), 0), ripe: rows.filter((parcel) => harvestInfo(parcel)).length };
  }), [parcels, barangayProfiles]);

  const harvestQueue = visibleParcels
    .map((parcel) => ({ parcel, harvest: harvestInfo(parcel) }))
    .filter(
      (
        row
      ): row is { parcel: FarmParcel; harvest: NonNullable<ReturnType<typeof harvestInfo>> } =>
        Boolean(row.harvest)
    )
    .sort((a, b) =>
      (a.harvest.estimatedDate || '9999').localeCompare(b.harvest.estimatedDate || '9999')
    );

  const gpsRate = visibleParcels.length ? Math.round((mappedCount / visibleParcels.length) * 100) : 0;

  const harvestDay = (value: string) => parseDate(value)?.toLocaleDateString('en-PH', { dateStyle: 'medium' }) || 'No date yet';
  const kpiItems = [
    {
      label: 'Registered farms',
      value: visibleParcels.length.toLocaleString(),
      note: 'Active farm records',
      icon: Wheat
    },
    {
      label: 'Close to harvest',
      value: harvestQueue.length.toLocaleString(),
      note: '70% grown or more',
      icon: Sprout
    },
    {
      label: 'Registered farmers',
      value: farmerCount.toLocaleString(),
      note: 'Each counted once',
      icon: Users
    },
    {
      label: 'Rice area',
      value: `${totalArea.toFixed(2)} ha`,
      note: `${mappedCount} farms on the map`,
      icon: MapPinned
    },
    {
      label: 'With location',
      value: `${gpsRate}%`,
      note: `${visibleParcels.length - mappedCount} without a location`,
      icon: CheckCircle2,
      valueToneClass: gpsRate === 100 ? 'text-emerald-800' : 'text-slate-900'
    }
  ];

  const metricOptions: { key: DashboardMetric; label: string }[] = [
    { key: 'ecosystem', label: 'Rice Ecosystem & Seed Type' },
    { key: 'barangay', label: 'Barangay Distribution' },
    { key: 'crop', label: 'Crop Stage Breakdown' },
    { key: 'yield', label: 'Projected Yield by Barangay' },
    { key: 'gps', label: 'GPS Verification Status' }
  ];

  const chartOptions: { key: ChartStyle; label: string }[] = [
    { key: 'pie', label: 'Pie' },
    { key: 'donut', label: 'Donut' },
    { key: 'bar', label: 'Bar' },
    { key: 'rank', label: 'Rank' },
    { key: 'area', label: 'Area' },
    { key: 'line', label: 'Line' }
  ];

  const selectedName = selectedBarangay === 'ALL' ? 'All 15 Barangays' : selectedBarangay.startsWith('SECTOR:') ?
    getPublicSectorLabel(selectedBarangay === 'SECTOR:coastal' ? 'coastal' : 'inland', landingPageConfig) : `Brgy. ${selectedBarangay}`;

  const printSummary = () => printOfficeDocument({
    title: 'Rice Registry Summary',
    sections: [
      { title: `${selectedName}, ${new Date().toLocaleDateString('en-PH', { dateStyle: 'long' })}`, rows: [['Measure', 'Value', 'Note'], ...kpiItems.map((item) => [item.label, item.value, item.note])] },
      { title: 'Crop stages', rows: [['Stage', 'Farms'], ...getSegments('crop', visibleParcels).map((stage) => [stage.name, stage.value])] },
      { title: 'Barangays', rows: [['Barangay', 'Farms', 'Area (ha)'], ...barangayStats.map((row) => [getBarangayLabel(row.barangay.name, barangayProfiles), row.count, row.area.toFixed(2)])] }
    ],
    signatories: ['Prepared by', 'Municipal Agriculturist']
  });

  const exportMasterlist = () => {
    const headers = [
      'Registry ID',
      'RSBSA Reference',
      'Farmer',
      'Barangay',
      'Rice Variety',
      'Farm Area (ha)',
      'Crop Stage',
      'Target Yield (MT)',
      'Latitude',
      'Longitude',
      'Registration Date'
    ];
    const rows = visibleParcels.map((parcel) => [
      parcel.tagNumber,
      parcel.swineNameOrId,
      parcel.raiserName,
      parcel.barangay,
      parcel.variety || parcel.breed,
      areaOf(parcel),
      cropStage(parcel),
      parcel.targetYieldMt,
      parcel.lat,
      parcel.lng,
      parcel.registrationDate
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map((value) => `"${String(value ?? '').replaceAll('"', '""')}"`).join(','))
      .join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `silago-rice-masterlist-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6">
      <div className="flex flex-col justify-between gap-6 xl:flex-row xl:items-center">
        <div>
          <h1 className="text-3xl font-extrabold leading-tight tracking-tight text-gov-ink">Dashboard</h1>
          <p className="mt-1 text-sm text-gov-muted">{selectedName}. {totalYield.toFixed(2)} MT projected, {todayCount} registered today, {activeLfts} active LFT {activeLfts === 1 ? 'officer' : 'officers'}.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 xl:max-w-xl xl:justify-end">
          <button type="button" onClick={printSummary} className="gov-btn gov-btn-secondary"><Printer className="h-4 w-4" /> Print summary</button>
          {permissions.canExportDatabase && <button type="button" onClick={exportMasterlist} className="gov-btn gov-btn-secondary"><Download className="h-4 w-4" /> Export CSV</button>}
          <label className="flex items-center gap-2 rounded-xl border border-gov-line bg-white px-3 text-xs font-bold text-slate-600"><MapPin className="h-4 w-4" />Barangay
            <select value={selectedBarangay} onChange={(event) => setSelectedBarangay(event.target.value)} className="max-w-44 cursor-pointer border-0 bg-transparent py-2 text-xs font-extrabold text-gov-ink">
              <option value="ALL">All 15 Barangays</option>
              {(['coastal', 'inland'] as const).map((sector) => <option key={sector} value={'SECTOR:' + sector}>{getPublicSectorLabel(sector, landingPageConfig)}</option>)}
              {getBarangayClassifications(barangayProfiles).map((zone) => <optgroup key={zone} label={zone}>
                {BARANGAYS.filter((barangay) => getBarangayZone(barangay.name, barangayProfiles) === zone).map((barangay) =>
                  <option key={barangay.name} value={barangay.name}>Brgy. {getBarangayLabel(barangay.name, barangayProfiles)}</option>)}
              </optgroup>)}
            </select></label>
        </div>
      </div>

      {/* Primary KPI Summary Strip */}
      <OfficeKpiStrip items={kpiItems} animate />
      <OfficeTasks parcels={visibleParcels} programs={subsidyPrograms} onNavigate={onNavigateToTab} />
      <StartHere isAdmin onNavigate={onNavigateToTab} onRegister={permissions.canAddParcels ? onOpenAddParcel : undefined} onPlanting={permissions.canAddParcels ? onOpenCropPlanting : undefined} />
      <BarangayField plants={plants} selected={selectedBarangay} onSelect={(name) => setSelectedBarangay(selectedBarangay === name ? 'ALL' : name)} />
      {/* Official Harvest Schedule Table */}
      <OfficePanel
        title="Harvest schedule"
        subtitle="Farms close to harvest, earliest first"
        noPadding
        rightContent={
          <button
            type="button"
            onClick={() => onNavigateToTab('eartags')}
            className="cursor-pointer py-2 text-sm font-semibold text-emerald-800 hover:underline"
          >
            See all farm records
          </button>
        }
      >
        {/* A phone shows each farm as one row to tap, so nothing is hidden to the side. */}
        <ul className="divide-y divide-gov-line text-sm md:hidden">{harvestQueue.slice(0, 8).map(({ parcel, harvest }) => <li key={parcel.tagNumber}>
          <button type="button" onClick={() => onSelectParcel(parcel)} className="w-full cursor-pointer p-4 text-left hover:bg-gov-green-soft">
            <span className="flex flex-wrap justify-between gap-x-3"><strong>{formatRegistryName(parcel.raiserName, registryPreferences.uppercaseNames)}</strong><span className="font-semibold">{harvestDay(harvest.estimatedDate)}</span></span>
            <span className="mt-1 block text-gov-muted">{parcel.barangay}, {areaOf(parcel).toFixed(2)} ha, {parcel.variety || parcel.breed || 'variety not recorded'}</span>
            <span className="mt-1 block">{harvest.stage}</span></button></li>)}
          {!harvestQueue.length && <li className="p-4 text-gov-muted">No farm in {selectedName} is close to harvest.</li>}</ul>
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[860px] text-left text-sm border-collapse">
            <thead className="border-b border-slate-200 bg-slate-50 text-sm font-semibold text-slate-700">
              <tr>
                <th className="px-4 py-2.5">Registry ID</th>
                <th className="px-4 py-2.5">Farmer and contact</th>
                <th className="px-4 py-2.5">Barangay</th>
                <th className="px-4 py-2.5">Rice variety</th>
                <th className="px-4 py-2.5 text-right">Area (ha)</th>
                <th className="px-4 py-2.5 text-right">Target yield</th>
                <th className="px-4 py-2.5">Crop stage</th>
                <th className="px-4 py-2.5">Harvest date</th>
                <th className="px-4 py-2.5 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {harvestQueue.length ? (
                harvestQueue.slice(0, 8).map(({ parcel, harvest }) => (
                  <tr key={parcel.tagNumber} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-mono font-semibold text-slate-900">
                      {parcel.tagNumber}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="font-semibold text-slate-900">{formatRegistryName(parcel.raiserName, registryPreferences.uppercaseNames)}</div>
                      <div className="text-xs text-slate-500">
                        {parcel.contactNumber || 'No contact recorded'}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-slate-700">{parcel.barangay}</td>
                    <td className="px-4 py-2.5 text-slate-700">
                      {parcel.variety || parcel.breed || '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold text-slate-900 tabular-nums">
                      {areaOf(parcel).toFixed(2)} ha
                    </td>
                    <td className="px-4 py-2.5 text-right text-slate-700 tabular-nums">
                      {Number(parcel.targetYieldMt || 0).toFixed(2)} MT
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-slate-800">{harvest.stage}</div>
                      <div className="mt-1 h-1.5 w-20 overflow-hidden rounded-xs bg-slate-200">
                        <div
                          className="chart-grow-x h-full bg-amber-600"
                          style={{ width: `${harvest.maturity}%` }}
                        />
                      </div>
                    </td>
                    <td className="px-4 py-2.5 font-medium text-slate-800 tabular-nums">
                      {harvestDay(harvest.estimatedDate)}
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      <button
                        type="button"
                        onClick={() => onSelectParcel(parcel)}
                        aria-label={`Open the record of ${parcel.raiserName}`}
                        className="gov-btn gov-btn-secondary"
                      >
                        Open
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-sm text-gov-muted">
                    No farm in {selectedName} is close to harvest.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </OfficePanel>
      <Fold title="Harvest forecast and crop analysis" hint="Estimated harvest, checking one farm, and saved analyses">
      <CropAnalysis barangay={selectedBarangay} onBarangay={setSelectedBarangay} onNavigate={onNavigateToTab} onGive={onGive} />

      </Fold>
      <Fold title="Charts and production" hint="Charts, crop stages, barangay ranking, harvests by season and seed results">
      {/* Registry Analytics & Distribution Panel */}
      <OfficePanel
        title="Rice Farm Visual Analytics & Charts"
        subtitle="Filter municipal agricultural metrics and inspect category totals."
        rightContent={
          <>
            <select
              value={metric}
              onChange={(event) => setMetric(event.target.value as DashboardMetric)}
              className="cursor-pointer rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 outline-none"
            >
              {metricOptions.map((option) => (
                <option key={option.key} value={option.key}>
                  {option.label}
                </option>
              ))}
            </select>

            <div className="inline-flex items-center rounded-md border border-slate-300 bg-slate-100 p-0.5">
              {chartOptions.map(({ key, label }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setChartStyle(key)}
                  className={`rounded-sm px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                    chartStyle === key
                      ? 'bg-white text-slate-900 border border-slate-300'
                      : 'text-slate-600 hover:text-slate-900 border border-transparent'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </>
        }
      >
        <div className="grid items-start gap-4 lg:grid-cols-12">
          <div className="lg:col-span-7 border border-slate-200 rounded-md bg-slate-50/60 p-4">
            <div className="mb-3 flex items-center justify-between text-xs border-b border-slate-200 pb-2">
              <span className="font-semibold text-slate-800">
                {metricOptions.find((option) => option.key === metric)?.label}
              </span>
              <span className="font-semibold text-slate-600 tabular-nums">
                {metric === 'yield'
                  ? `${segmentTotal.toFixed(2)} MT projected`
                  : `${segmentTotal} total farms`}
              </span>
            </div>
            <Chart
              key={`${metric}/${chartStyle}/${selectedBarangay}`}
              segments={segments}
              total={segmentTotal}
              style={chartStyle}
              unit={metric === 'yield' ? 'MT' : 'farms'}
            />
          </div>

          <div className="lg:col-span-5 border border-slate-200 rounded-md overflow-hidden">
            <div className="bg-slate-50 px-3.5 py-2 border-b border-slate-200 flex items-center justify-between text-[11px]">
              <span className="font-bold uppercase tracking-wide text-slate-700">
                Distribution Ledger
              </span>
              <span className="font-medium text-slate-500">{segments.length} groups</span>
            </div>
            {segments.length ? (
              <div className="max-h-72 overflow-y-auto divide-y divide-slate-200 bg-white">
                {segments.map((segment) => {
                  const percent = segmentTotal ? Math.round((segment.value / segmentTotal) * 100) : 0;
                  return (
                    <div
                      key={segment.name}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-xs"
                          style={{ backgroundColor: segment.color }}
                        />
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-900">{segment.name}</p>
                          <p className="truncate text-[11px] text-slate-500">{segment.description}</p>
                        </div>
                      </div>
                      <div className="shrink-0 text-right tabular-nums">
                        <p className="font-bold text-slate-900">
                          {metric === 'yield'
                            ? `${segment.value.toFixed(2)} MT`
                            : `${segment.value} ${segment.value === 1 ? 'farm' : 'farms'}`}
                        </p>
                        <p className="text-[10px] font-semibold text-slate-500">{percent}%</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <EmptyState text="No records match this metric yet." />
            )}
          </div>
        </div>
      </OfficePanel>

      {/* Operational Breakdown Row */}
      <section className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-6">
          <OfficePanel
            title="Rice Crop Stage Summary"
            subtitle="Registered farm count grouped by crop growth stage"
            rightContent={
              <span className="text-[11px] font-semibold text-slate-600 tabular-nums">
                {visibleParcels.length} farms
              </span>
            }
          >
            <div className="space-y-3 text-xs">
              {getSegments('crop', visibleParcels).map((stage) => {
                const pct = visibleParcels.length
                  ? Math.round((stage.value / visibleParcels.length) * 100)
                  : 0;
                return (
                  <div key={stage.name}>
                    <div className="mb-1 flex justify-between gap-3 font-medium text-slate-700">
                      <span>{stage.name}</span>
                      <span className="shrink-0 font-semibold text-slate-900 tabular-nums">
                        {stage.value} farms ({pct}%)
                      </span>
                    </div>
                    <div className="h-3 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="chart-grow-x h-full transition-all"
                        style={{
                          width: `${visibleParcels.length ? (stage.value / visibleParcels.length) * 100 : 0}%`,
                          backgroundColor: stage.color
                        }}
                      />
                    </div>
                  </div>
                );
              })}
              {visibleParcels.length === 0 && (
                <EmptyState text="Crop stage distribution will appear as farm records are added." />
              )}
            </div>
          </OfficePanel>
        </div>

        <div className="lg:col-span-6">
          <OfficePanel
            title="Barangay Coverage Ranking"
            subtitle="Leading barangays by registered farms and mapped rice area"
            rightContent={
              <button
                type="button"
                onClick={() => onNavigateToTab('map')}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 hover:underline cursor-pointer"
              >
                <span>Open Map</span>
                <ArrowRight className="h-3 w-3" />
              </button>
            }
          >
            {barangayStats.length ? (
              <div className="space-y-2.5 text-xs">
                {barangayStats.slice(0, 6).map((row, index) => (
                  <button
                    key={row.barangay.name}
                    type="button"
                    onClick={() => onSelectBarangay(row.barangay)}
                    className="flex w-full items-center gap-3 text-left hover:bg-slate-50 p-1 rounded-md transition cursor-pointer"
                  >
                    <span className="w-6 text-right text-[11px] font-semibold text-slate-500 tabular-nums">
                      {index + 1}.
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="mb-1 flex justify-between gap-2 font-medium text-slate-800">
                        <span className="truncate font-semibold">Brgy. {getBarangayLabel(row.barangay.name, barangayProfiles)}</span>
                        <span className="shrink-0 font-semibold text-slate-700 tabular-nums">
                          {row.count} farms &middot; {row.area.toFixed(2)} ha
                        </span>
                      </span>
                      <span className="block h-2.5 overflow-hidden rounded-full bg-slate-100">
                        <span
                          className="chart-grow-x block h-full rounded-full bg-emerald-700"
                          style={{
                            width: `${Math.max(4, (row.area / Math.max(1, barangayStats[0].area)) * 100)}%`
                          }}
                        />
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <EmptyState text="Barangay totals will appear as farm records are added." />
            )}
          </OfficePanel>
        </div>
      </section>

      <SeasonProductionPanel parcels={visibleParcels} onSelectParcel={onSelectParcel} />
      </Fold>
      <LatestUpdates parcels={visibleParcels} onSelectParcel={onSelectParcel} />
    </div>
  );
};

function Chart({
  segments,
  total,
  style,
  unit
}: {
  segments: Segment[];
  total: number;
  style: ChartStyle;
  unit: 'farms' | 'MT';
}) {
  if (!segments.length || total === 0) {
    return <EmptyState text="Add rice farm records to generate distribution charts." />;
  }

  if (style === 'pie' || style === 'donut') {
    const gradient = `conic-gradient(${segments
      .reduce<{ css: string; cursor: number }>(
        (state, segment) => {
          const start = state.cursor;
          const end = start + (segment.value / total) * 100;
          return { css: `${state.css}${segment.color} ${start}% ${end}%,`, cursor: end };
        },
        { css: '', cursor: 0 }
      )
      .css.slice(0, -1)})`;

    return (
      <div className="flex min-h-64 flex-col items-center justify-center gap-5 sm:flex-row">
        <div
          className={`chart-sweep relative h-44 w-44 shrink-0 rounded-full ${
            style === 'donut' ? 'border border-slate-200' : ''
          }`}
          style={{ background: gradient }}
        >
          {style === 'donut' && (
            <div className="absolute inset-8 flex flex-col items-center justify-center rounded-full bg-white text-center border border-slate-200">
              <strong className="text-xl font-bold text-slate-900 tabular-nums">
                {unit === 'MT' ? total.toFixed(1) : total}
              </strong>
              <span className="text-[10px] font-semibold uppercase text-slate-500">{unit}</span>
            </div>
          )}
        </div>
        <div className="grid w-full grid-cols-2 gap-x-4 gap-y-2 text-[11px] sm:max-w-xs">
          {segments.map((segment) => (
            <div key={segment.name} className="flex min-w-0 items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-xs"
                style={{ backgroundColor: segment.color }}
              />
              <span className="truncate text-slate-700">{segment.name}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (style === 'rank') {
    return (
      <div className="flex min-h-64 flex-col justify-center gap-2.5">
        {[...segments]
          .sort((a, b) => b.value - a.value)
          .slice(0, 9)
          .map((segment, index) => (
            <div
              key={segment.name}
              className="grid grid-cols-[24px_minmax(100px,1fr)_minmax(80px,2fr)_48px] items-center gap-2 text-[11px]"
            >
              <span className="text-right font-semibold text-slate-500 tabular-nums">{index + 1}</span>
              <span className="truncate font-medium text-slate-800">{segment.name}</span>
              <span className="h-2.5 overflow-hidden rounded-xs bg-slate-200">
                <span
                  className="chart-grow-x block h-full"
                  style={{
                    ['--d' as string]: `${index * 50}ms`,
                    width: `${(segment.value / Math.max(...segments.map((row) => row.value), 1)) * 100}%`,
                    backgroundColor: segment.color
                  }}
                />
              </span>
              <span className="text-right font-bold text-slate-900 tabular-nums">{segment.value}</span>
            </div>
          ))}
      </div>
    );
  }

  if (style === 'bar') {
    return (
      <div className="flex min-h-64 items-end justify-around gap-3 overflow-x-auto border-b border-slate-300 px-2 pb-1 pt-4">
        {segments.slice(0, 12).map((segment, index) => (
          <div key={segment.name} className="flex h-56 min-w-10 flex-col items-center justify-end gap-1.5">
            <span className="text-[10px] font-semibold text-slate-700 tabular-nums">{segment.value}</span>
            <div
              className="chart-grow-y w-8 rounded-t-xs transition-all"
              style={{
                ['--d' as string]: `${index * 50}ms`,
                height: `${Math.max(4, (segment.value / Math.max(...segments.map((row) => row.value), 1)) * 80)}%`,
                backgroundColor: segment.color
              }}
            />
            <span className="max-w-16 truncate text-[10px] text-slate-600" title={segment.name}>
              {segment.name}
            </span>
          </div>
        ))}
      </div>
    );
  }

  const points = segments.slice(0, 12).map((segment, index) => ({
    x: 20 + index * (360 / Math.max(Math.min(segments.length, 12) - 1, 1)),
    y: 120 - (segment.value / Math.max(...segments.map((row) => row.value), 1)) * 100
  }));
  const line = points.map((point, index) => `${index ? 'L' : 'M'} ${point.x} ${point.y}`).join(' ');
  const area = `${line} L ${points.at(-1)?.x || 380} 132 L ${points[0]?.x || 20} 132 Z`;

  return (
    <div className="min-h-64 pt-4">
      <svg viewBox="0 0 400 150" className="h-56 w-full" role="img" aria-label="Registry category comparison">
        <defs>
          <linearGradient id="rice-chart-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#1b4332" stopOpacity=".28" />
            <stop offset="100%" stopColor="#1b4332" stopOpacity=".02" />
          </linearGradient>
        </defs>
        {[30, 75, 120].map((y) => (
          <line key={y} x1="12" x2="390" y1={y} y2={y} stroke="#cbd5e1" strokeDasharray="3 4" />
        ))}
        {style === 'area' && <path className="chart-fade" d={area} fill="url(#rice-chart-fill)" />}
        <path
          className="chart-draw"
          pathLength={1}
          d={line}
          fill="none"
          stroke="#1b4332"
          strokeWidth={style === 'line' ? 2.5 : 2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {points.map((point, index) => (
          <g key={segments[index].name}>
            <circle cx={point.x} cy={point.y} r="3.5" fill="white" stroke="#1b4332" strokeWidth="2" />
            <text x={point.x} y="146" textAnchor="middle" fontSize="8" fill="#475569">
              {segments[index].name.slice(0, 11)}
            </text>
            <title>
              {segments[index].name}: {segments[index].value}
            </title>
          </g>
        ))}
      </svg>
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="flex min-h-32 items-center justify-center bg-white px-4 py-6 text-center text-xs text-slate-500">
      {text}
    </div>
  );
}
