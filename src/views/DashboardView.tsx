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
        name: 'With a location',
        value: mapped,
        color: '#1b4332',
        description: 'Shown on the map'
      },
      {
        name: 'No location yet',
        value: parcels.length - mapped,
        color: '#b45309',
        description: 'Not shown on the map'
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
        name: 'No crop recorded',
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

  // Crop stages have their own panel below.
  const metricOptions: { key: DashboardMetric; label: string }[] = [
    { key: 'ecosystem', label: 'Farms by kind of field' },
    { key: 'barangay', label: 'Farms by barangay' },
    { key: 'yield', label: 'Expected harvest by barangay' },
    { key: 'gps', label: 'Farms with a location' }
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
      <OfficePanel title="Count the farms" subtitle="Choose what to count. The longest bar is the highest."
        rightContent={<label className="flex items-center gap-2 text-sm font-semibold">Show<select value={metric} onChange={(event) => setMetric(event.target.value as DashboardMetric)} className="cursor-pointer rounded-md border border-gov-line bg-white px-2.5 py-2 text-sm">
          {metricOptions.map((option) => <option key={option.key} value={option.key}>{option.label}</option>)}</select></label>}>
        {!segments.length || !segmentTotal ? <EmptyState text="Nothing is recorded for this yet." /> : <ul key={`${metric}/${selectedBarangay}`} aria-label="Farm counts" className="space-y-4 text-sm">{segments.map((segment) => <li key={segment.name}>
          <div className="mb-1 flex flex-wrap justify-between gap-x-4"><span className="font-semibold">{segment.name}<span className="ml-2 font-normal text-gov-muted">{segment.description}</span></span>
            <span className="tabular-nums"><strong>{metric === 'yield' ? `${segment.value.toFixed(2)} MT` : `${segment.value} ${segment.value === 1 ? 'farm' : 'farms'}`}</strong> ({Math.round(segment.value / segmentTotal * 100)}%)</span></div>
          <div aria-hidden="true" className="h-3 overflow-hidden rounded bg-slate-100"><div className="chart-grow-x h-full rounded bg-gov-green" style={{ width: `${segment.value / Math.max(...segments.map((row) => row.value)) * 100}%` }} /></div></li>)}</ul>}
      </OfficePanel>

      {/* Operational Breakdown Row */}
      <section className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-6">
          <OfficePanel
            title="Crop stages"
            subtitle="How far the crops have grown"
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
            title="Barangays with the most rice"
            subtitle="The six with the largest rice area"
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

function EmptyState({ text }: { text: string }) {
  return (
    <div className="flex min-h-32 items-center justify-center bg-white px-4 py-6 text-center text-xs text-slate-500">
      {text}
    </div>
  );
}
