import { farmerKey } from '../data/officeRegistry';
import { HarvestWatch, LatestUpdates } from '../components/FieldActivity';
import { isUserAuthorizedForBarangay } from '../data/barangays';
import React, { useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { BARANGAYS } from '../data/barangays';
import { FarmParcel, Barangay, PortalTab } from '../types';
import { OfficeKpiStrip, OfficePanel } from '../components/OfficeFormPrimitives';
import {
  Wheat,
  MapPin,
  Clock,
  Plus,
  Compass,
  Printer,
  Search,


  Eye
} from 'lucide-react';

interface LftDashboardViewProps {
  onNavigateToTab: (tab: PortalTab) => void;
  onSelectParcel: (parcel: FarmParcel) => void;
  onOpenAddParcel: () => void;
  onOpenCropPlanting?: () => void;
  onSelectBarangay?: (barangay: Barangay) => void;
}

/**
 * Municipal Agriculture Office workstation view for Local Farmer Technicians (LFTs).
 */
export const LftDashboardView: React.FC<LftDashboardViewProps> = ({
  onNavigateToTab,
  onSelectParcel,
  onOpenAddParcel,
  onOpenCropPlanting
}) => {
  const { parcels, currentUser } = useApp();
  const [searchTerm, setSearchTerm] = useState('');

  const assignedBarangayList = useMemo(() => BARANGAYS
    .filter(b => isUserAuthorizedForBarangay(currentUser, b.name))
    .map(b => b.name), [currentUser]);
  const lftParcels = useMemo(() => parcels.filter(p =>
    isUserAuthorizedForBarangay(currentUser, p.barangay)
  ), [parcels, currentUser]);
  const metrics = useMemo(() => ({
    totalFarmers: new Set(lftParcels.map(farmerKey)).size,
    totalParcels: lftParcels.length,
    totalAreaHa: lftParcels.reduce((sum, p) => sum + Number(p.areaHa ?? p.weightKg ?? 0), 0).toFixed(2),
    pendingValidation: lftParcels.filter(p => p.parcelVerificationStatus !== 'Verified by MAO').length
  }), [lftParcels]);

  const recentSubmissions = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return lftParcels.filter(p => [p.raiserName, p.tagNumber, p.swineNameOrId, p.barangay, p.breed]
      .some(value => value?.toLowerCase().includes(q)))
      .sort((a,b) => (b.registrationDate || '').localeCompare(a.registrationDate || ''))
      .slice(0, 8);
  }, [lftParcels, searchTerm]);
  const kpiItems = [
    {
      label: 'Assigned Farmers',
      value: metrics.totalFarmers,
      note: `${metrics.totalParcels} registered farm lots`,
      icon: Wheat
    },
    {
      label: 'Registered Area',
      value: `${metrics.totalAreaHa} ha`,
      note: 'Total farm area',
      icon: MapPin,
      valueToneClass: 'text-emerald-800'
    },
    {
      label: 'Awaiting Verification',
      value: metrics.pendingValidation,
      note: 'Pending or flagged parcels',
      icon: Clock },


    { label: 'Assigned Barangays', value: assignedBarangayList.length, note: 'Silago, Southern Leyte', icon: Compass }
  ];


  return (
    <div className="mx-auto w-full max-w-7xl space-y-4">
      {/* Official Office LFT Header */}
      <header className="bg-white border border-gov-line border-t-2 border-t-gov-forest rounded overflow-hidden">
        <div className="px-5 py-4">
          <p className="gov-eyebrow">
            LFT Field Operations &bull; {currentUser?.name || 'Local Farmer Technician'} &bull;{' '}
            {currentUser?.title || 'Field Officer'}
          </p>
          <h1 className="gov-heading mt-1 text-lg sm:text-xl">
            LFT Field Dashboard
          </h1>
          <p className="mt-0.5 text-xs text-gov-muted">
            Covering {assignedBarangayList.length} assigned barangay
            {assignedBarangayList.length === 1 ? '' : 's'} in Silago, Southern Leyte.
          </p>
        </div>

        <div className="bg-gov-canvas/70 border-t border-gov-line px-5 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenAddParcel}
              className="gov-btn gov-btn-primary"
            >
              <Plus className="w-3.5 h-3.5 " />
              <span>Register Rice Farm</span>
            </button>

            {onOpenCropPlanting && (
              <button
                type="button"
                onClick={onOpenCropPlanting}
                className="gov-btn gov-btn-secondary"
              >
                <Wheat className="w-3.5 h-3.5 text-gov-gold" />
                <span>Crop &amp; Planting Form</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onNavigateToTab('map')}
              className="gov-btn gov-btn-secondary"
            >
              <Compass className="w-3.5 h-3.5 text-gov-muted" />
              <span>GIS Map</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigateToTab('reports')}
              className="gov-btn gov-btn-primary"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Barangay Masterlist</span>
            </button>
          </div>
        </div>
      </header>

      {/* 4-Column LFT Summary Strip */}
      <OfficeKpiStrip items={kpiItems} />

      <HarvestWatch parcels={lftParcels} onSelectParcel={onSelectParcel} />
      <LatestUpdates parcels={lftParcels} onSelectParcel={onSelectParcel} />

      <div className="min-w-0">

          <OfficePanel
            title="Recent Field Submissions"
            subtitle="Search by farmer, RSBSA, parcel ID or barangay"
            noPadding
            rightContent={
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search" aria-label="Search farm records"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search farm records"
                  className="pl-8 pr-3 py-1 bg-white border border-slate-300 rounded-md text-xs text-slate-800 placeholder:text-slate-400 outline-none focus:border-emerald-700"
                />
              </div>
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-bold uppercase tracking-wider text-[10.5px]">
                    <th className="py-2.5 px-3">Farmer &amp; RSBSA</th>
                    <th className="py-2.5 px-3">Barangay &amp; Variety</th>
                    <th className="py-2.5 px-3 text-right">Area</th>
                    <th className="py-2.5 px-3 text-center">Status</th>
                    <th className="py-2.5 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {recentSubmissions.length > 0 ? (
                    recentSubmissions.map((parcel) => (
                      <tr key={parcel.tagNumber} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3">
                          <strong className="font-semibold text-slate-900 block">
                            {parcel.raiserName}
                          </strong>
                          <span className="text-[10.5px] font-mono text-slate-500">
                            {parcel.swineNameOrId || parcel.tagNumber}
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="text-slate-800 block font-medium">
                            {parcel.barangay}
                          </span>
                          <span className="text-[10.5px] text-slate-500 block">{parcel.breed}</span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-semibold text-slate-800 tabular-nums">
                          {parcel.areaHa ?? parcel.weightKg} ha
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <span className={`inline-flex rounded px-2 py-1 text-[11px] font-semibold ${parcel.parcelVerificationStatus === 'Verified by MAO' ? 'bg-emerald-50 text-emerald-800' : parcel.parcelVerificationStatus === 'Flagged / Needs Revision' ? 'bg-red-50 text-red-800' : 'bg-amber-50 text-amber-900'}`}>
                            {parcel.parcelVerificationStatus || 'Pending Verification'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => onSelectParcel(parcel)}
                            className="px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer"
                          >
                            Inspect
                          </button>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-xs text-slate-500">
                        {searchTerm ? 'No matching farm records.' : 'No registered farms in your assigned barangays.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-[11px]">
              <span className="text-slate-600">
                Showing {recentSubmissions.length} of {lftParcels.length} assigned parcels
              </span>
              <button
                type="button"
                onClick={() => onNavigateToTab('eartags')}
                className="font-semibold text-emerald-800 hover:underline cursor-pointer"
              >
                View Full Database &rarr;
              </button>
            </div>
          </OfficePanel>
      </div>
    </div>
  );
};
