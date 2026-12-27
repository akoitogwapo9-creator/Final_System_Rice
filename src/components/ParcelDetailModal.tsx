import { dayText } from '../data/aidPriority';
import { OfficeRegistryVerification } from './OfficeRegistryVerification';
import { displayFarmerReference, farmerKey, farmLabel } from '../data/officeRegistry';
import { formatRegistryDate, formatRegistryName } from '../data/registryPreferences';
import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { RecordChanges } from './RecordChanges';
import { FarmParcel, SeasonalProductionRecord } from '../types';
import { canUserRecordSeasonalProduction } from '../utils/rbac';
import { getFarmerPhoto } from '../data/photos';
import { calculateCropGrowthStage } from '../data/riceVarieties';
import { getRecordedCropValue, hasActualProduction } from '../data/seasonalProduction';
import { SafeImage } from './SafeImage';
import {
  X,
  MapPin,
  User,
  ShieldCheck,
  Printer,
  Edit2,
  AlertTriangle,
  PlusCircle
} from 'lucide-react';
import { DaLogo, SilagoSeal, BagOngSilagoLogo, OfficialSealsTrio } from './Seals';
import { SeasonalProductionModal } from './SeasonalProductionModal';
import { FarmPlan } from './FarmPlan';
import { FarmerCardButton } from './FarmerCard';
import { FarmReports } from './FarmReports';
import { FarmerDocuments } from './FarmerDocuments';
import { gpsAccuracyText } from '../data/gpsCheck';
import { AidHistory } from './AidPriority';
import { getParcelCustomFields, useRegistryFormSchema } from '../data/formSchema';

export type ParcelModalTab = 'profile' | 'certificate';

interface ParcelDetailModalProps {
  parcel: FarmParcel | null;
  initialTab?: ParcelModalTab;
  onClose: () => void;
  onEdit?: (parcel: FarmParcel) => void;
  onGive?: (parcel: FarmParcel) => void;
  onDelete?: (tagNumber: string) => Promise<void> | void;
}

export const ParcelDetailModal: React.FC<ParcelDetailModalProps> = ({
  parcel: initialParcel,
  initialTab = 'profile',
  onClose,
  onEdit,
  onGive,
  onDelete
}) => {
  const [activeTab, setActiveTab] = useState<ParcelModalTab>(initialTab);
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [seasonalModalOpen, setSeasonalModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<SeasonalProductionRecord | null>(null);
  const { parcels, permissions, currentUser, registryPreferences } = useApp();
  const parcel = parcels.find((item) => item.tagNumber === initialParcel?.tagNumber) || initialParcel;
  const formSchema = useRegistryFormSchema();

  if (!parcel) return null;
  const canRecordHarvest = canUserRecordSeasonalProduction(currentUser, parcel.barangay);

  const customFieldEntries = Object.entries({
    ...getParcelCustomFields(parcel.tagNumber),
    ...(parcel.customFields || {})
  })
    .filter(([, val]) => String(val ?? '').trim() !== '')
    .map(([id, val]) => ({
      id,
      label: formSchema.getLabel(id, id),
      value: String(val)
    }));

  const farmerPhoto = getFarmerPhoto(parcel);

  // Safe field extractions with comprehensive fallbacks
  const seasonalRecords = Array.isArray(parcel?.seasonalRecords) ? parcel.seasonalRecords : [];
  const areaHa = Number(parcel.weightKg ?? parcel.areaHa ?? parcel.farm_area_ha ?? 0);
  // A missing location stays blank. It never borrows the middle of the town.
  const place = Number.isFinite(parcel.lat) && Number.isFinite(parcel.lng) && (parcel.lat || parcel.lng) ? `${Number(parcel.lat).toFixed(5)}, ${Number(parcel.lng).toFixed(5)}` : '';
  const checked = parcel.parcelVerificationStatus === 'Verified by MAO';

  const cropStage = parcel.plantingDate && parcel.breed
    ? calculateCropGrowthStage(parcel.plantingDate, parcel.breed)
    : null;
  const profileDetails = [
    ['Farm parcel number', farmLabel(parcel)],
    ['Registration Parcel ID', parcel.tagNumber],
    ['RSBSA No. / Reference', displayFarmerReference(parcel)],
    ['Date of Birth', formatRegistryDate(parcel.birthday, registryPreferences.dateFormat)],
    ['Sex', parcel.farmerSex],
    ['Contact Number', parcel.contactNumber],
    ['Email', parcel.farmerEmail],
    ['Farm Barangay', parcel.barangay],
    ['Purok / Sitio', parcel.purok],
    ['Farm Area', areaHa ? `${areaHa.toFixed(registryPreferences.areaPrecision)} ha` : ''],
    ['GPS Coordinates', place],
    ['GPS Accuracy', gpsAccuracyText(parcel)],
    ['Rice Variety', getRecordedCropValue(parcel.breed)],
    ['Seed Type', getRecordedCropValue(parcel.seedType)],
    ['Tenure', getRecordedCropValue(parcel.sex || parcel.tenure)],
    ['Agro-Ecosystem', getRecordedCropValue(parcel.purpose || parcel.ecosystem)],
    ['Irrigation Association', getRecordedCropValue(parcel.irrigationAssociation)],
    ['Cropping Season', getRecordedCropValue(parcel.croppingSeason || parcel.season)],
    ['Planting Date', parcel.plantingDate],
    ['Target Yield', parcel.targetYieldMt == null ? '' : `${parcel.targetYieldMt.toFixed(2)} MT`],
    ['RSBSA & Insurance', parcel.vaccinationStatus],
    ['Crop Stage', cropStage?.stage],
    ['Estimated Harvest Date', cropStage?.estimatedHarvestDate],
    ...customFieldEntries.map(({ label, value }) => [label, value])
  ];

  const known = profileDetails.filter(([, value]) => value && value !== 'N/A'), blank = profileDetails.filter(([, value]) => !value || value === 'N/A');

  return (
    <div className="fixed inset-0 z-100 flex justify-end bg-black/40 backdrop-blur-xs animate-in fade-in duration-200" onClick={(event) => {
      if (!seasonalModalOpen && event.target === event.currentTarget) onClose();
    }}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white text-gov-ink w-full max-w-xl h-full shadow-2xl border-l border-gov-line animate-in slide-in-from-right duration-250 flex flex-col"
      >
        {/* Drawer Top Bar */}
        <div className="bg-gov-forest text-white p-4 sm:p-5 relative shrink-0 border-b-2 border-gov-gold">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-mono font-bold bg-white/15 text-emerald-200 border border-white/20 px-2 py-0.5 rounded-sm">
                  {parcel.tagNumber}
                </span>
                <span className="text-[10px] font-mono text-white/85 bg-black/25 px-2 py-0.5 rounded-sm">
                  {parcel.swineNameOrId}
                </span>
                <span className="text-[10px] font-semibold text-amber-200">
                  {parcel.syncStatus}
                </span>
              </div>
              <h2 className="text-lg sm:text-xl font-serif font-bold text-white mt-1.5 truncate">
                {formatRegistryName(parcel.raiserName, registryPreferences.uppercaseNames)}
              </h2>
              <p className="text-xs text-white/75 flex items-center gap-1.5 mt-0.5 truncate">
                <MapPin className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span>{parcel.address}</span>
              </p>
            </div>
            <button
              onClick={onClose}
              type="button"
              className="p-1 rounded text-white/65 hover:text-white hover:bg-white/10 transition cursor-pointer shrink-0"
              title="Close panel (Esc)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Navigation Tabs */}
        <div className="flex items-center gap-1 px-4 sm:px-6 pt-2 bg-gov-forest-dark border-t border-white/10 overflow-x-auto text-xs shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            className={`px-3.5 py-2 font-semibold rounded-t transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap text-xs ${
              activeTab === 'profile'
                ? 'bg-white text-gov-ink'
                : 'text-white/75 hover:text-white hover:bg-white/10'
            }`}
          >
            <User className="w-3.5 h-3.5 text-gov-green" />
            <span>Farm record</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('certificate')}
            className={`px-3.5 py-2 font-bold rounded-t transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap text-xs ${
              activeTab === 'certificate'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-300 hover:text-white hover:bg-white/10'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 text-amber-500" />
            <span>Certificate</span>
          </button>
        </div>

        {/* Content Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-6">
          {activeTab === 'profile' && <OfficeRegistryVerification key={parcel.tagNumber} parcel={parcel} />}
          {/* Certificate View */}
          {activeTab === 'certificate' ? (
            <div id="printable-certificate-document" className="mx-auto max-w-4xl p-5 sm:p-8 bg-white border border-emerald-900/15 rounded-2xl space-y-5 text-center shadow-sm relative">
              <button
                type="button"
                onClick={() => setActiveTab('profile')}
                className="absolute top-3 right-3 text-xs text-slate-500 hover:text-slate-800 underline font-sans cursor-pointer"
              >
                Back to the record
              </button>

              <OfficialSealsTrio className="justify-center" />

              <div>
                <p className="text-[10px] uppercase tracking-widest text-slate-500 font-sans font-bold">
                  MUNICIPALITY OF SILAGO • DEPARTMENT OF AGRICULTURE
                </p>
                <h3 className="text-lg font-serif font-bold text-[#0B2545] uppercase tracking-wide mt-0.5">
                  Official Certificate of Rice Parcel Georeferencing
                </h3>
                <p className="text-[11px] text-slate-500 italic">
                  From the rice farm registry of the Municipal Agriculture Office
                </p>
              </div>

              <div className="border-t border-b border-amber-200/80 py-4 text-left text-xs space-y-2 font-sans">
                <p>
                  This certifies that the rice farm with Parcel ID{' '}
                  <strong className="font-mono text-emerald-800">{parcel.tagNumber}</strong>,
                  registered to <strong className="text-slate-900">{formatRegistryName(parcel.raiserName, registryPreferences.uppercaseNames)}</strong>,
                  located at <strong>{parcel.address}</strong>, {checked ? 'is in the registry and was checked by the Municipal Agriculture Office.' : 'is in the registry. The Municipal Agriculture Office has not checked this farm yet.'}
                </p>
                <div className="grid grid-cols-2 gap-2 bg-white/70 p-3 rounded-xl border border-amber-200">
                  <div>
                    <span className="text-[10px] text-slate-500 block">Rice variety:</span>
                    <strong className="text-slate-800">{getRecordedCropValue(parcel.breed) || 'Not recorded'}</strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 block">Farm area:</span>
                    <strong className="text-emerald-700">{parcel.weightKg} Hectares</strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 block">Tenure:</span>
                    <strong className="text-slate-800">{getRecordedCropValue(parcel.sex) || 'N/A'}</strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 block">Kind of field:</span>
                    <strong className="text-slate-800">{getRecordedCropValue(parcel.purpose) || 'N/A'}</strong>
                  </div>
                  {parcel.irrigationAssociation && (
                    <div className="col-span-2">
                      <span className="text-[10px] text-slate-500 block">Irrigation Association (IA):</span>
                      <strong className="text-teal-800">{parcel.irrigationAssociation}</strong>
                    </div>
                  )}
                  <div>
                    <span className="text-[10px] text-slate-500 block">Location:</span>
                    <span className="font-mono text-[11px] text-slate-700">
                      {place || 'Not recorded'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 block">Insurance Status:</span>
                    <strong className="text-gov-green">{parcel.vaccinationStatus}</strong>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-around pt-2 text-[11px]">
                <div className="text-center">
                  <div className="w-32 border-b border-slate-700 mx-auto mb-1"></div>
                  <strong className="block text-slate-800">Engr. Arnaldo M. Valdez</strong>
                  <span className="text-slate-500 text-[10px]">Municipal Agriculturist / MAO Silago</span>
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold transition inline-flex items-center gap-2 cursor-pointer shadow-sm"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print Official Certificate
                </button>
              </div>
            </div>
          ) : (
            <article className="overflow-hidden rounded-lg border border-gov-line bg-white">
              <header className="flex items-start gap-4 border-b border-gov-line bg-gov-green-soft px-4 py-4 sm:px-5">
                <SafeImage src={farmerPhoto} alt={formatRegistryName(parcel.raiserName, registryPreferences.uppercaseNames)} fallbackType="farmer" className="h-16 w-16 rounded border border-gov-line object-cover" containerClassName="shrink-0" />
                <div className="min-w-0">
                  <h3 className="font-serif text-lg font-bold text-slate-900">{formatRegistryName(parcel.raiserName, registryPreferences.uppercaseNames)}</h3>
                  <p className="mt-1 text-xs text-slate-600">{parcel.residential_address || parcel.address || 'N/A'}</p>
                </div>
              </header>

              <section className="p-4 sm:p-5" aria-label="Farmer profile and land details">
                <h4 className="mb-3 text-sm font-semibold text-gov-ink">Farmer and farm</h4>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-3 ">
                  {known.map(([label, value], index) => (
                    <div key={`${label}-${index}`} className="min-w-0 border-t border-slate-100 pt-2">
                      <dt className="text-sm text-gov-muted">{label}</dt>
                      <dd className="mt-0.5 break-words text-sm font-semibold text-gov-ink">{value || 'N/A'}</dd>
                    </div>
                  ))}
                </dl>
                {blank.length > 0 && <details className="mt-4 text-sm"><summary className="cursor-pointer font-semibold text-gov-green">{blank.length} not filled in yet</summary><p className="mt-1 text-slate-700">{blank.map(([label]) => label).join(', ')}</p></details>}
              </section>

              <section className="border-t border-gov-line" aria-label="Seasonal harvest history">
                <header className="flex flex-wrap items-center justify-between gap-2 bg-gov-green-soft px-4 py-3 sm:px-5">
                  <h4 className="text-sm font-semibold text-gov-ink">Harvests by season</h4>
                  {canRecordHarvest && (
                    <button type="button" onClick={() => {
                      setEditingRecord(null);
                      setSeasonalModalOpen(true);
                    }} className="gov-btn gov-btn-secondary">
                      <PlusCircle className="h-3.5 w-3.5" />
                      Add a harvest
                    </button>
                  )}
                </header>

                {seasonalRecords.length === 0 ? <p className="px-4 py-4 text-sm sm:px-5">No planting or harvest is recorded yet.</p> :
                  <ul className="divide-y divide-gov-line text-sm">{seasonalRecords.map((record) => {
                    const actual = hasActualProduction(record);
                    const facts = [['Planted', dayText(record.plantingDate)], ['Harvested', dayText(record.actualHarvestDate || (actual ? record.harvestDate : ''))],
                      ['Harvest', actual ? `${record.actualProductionVolumeMt.toFixed(2)} MT${record.actualProductionBags != null ? `, ${record.actualProductionBags} bags` : ''}` : ''],
                      ['Per hectare', actual ? `${record.yieldMtPerHa.toFixed(2)} MT` : ''], ['Gross income', actual && record.grossIncome != null ? `₱${record.grossIncome.toLocaleString()}` : '']].filter(([, value]) => value);
                    return <li key={record.id} className="px-4 py-4 sm:px-5">
                      <div className="flex flex-wrap items-start justify-between gap-3"><div><strong className="block">{getRecordedCropValue(record.seasonName || record.season) || 'Season not recorded'}</strong>
                        <span className="text-gov-muted">{[getRecordedCropValue(record.seedVariety), getRecordedCropValue(record.seedType)].filter(Boolean).join(', ') || 'Variety not recorded'}. {getRecordedCropValue(record.productionStatus) || 'Status not recorded'}</span></div>
                        {canRecordHarvest && <button type="button" className="gov-btn gov-btn-secondary" onClick={() => { setEditingRecord(record); setSeasonalModalOpen(true); }}>Edit</button>}</div>
                      {facts.length > 0 && <dl className="mt-3 grid grid-cols-2 gap-3">{facts.map(([label, value]) => <div key={label}><dt className="text-gov-muted">{label}</dt><dd className="font-semibold tabular-nums">{value}</dd></div>)}</dl>}
                      <details className="mt-3"><summary className="cursor-pointer font-semibold text-gov-green">Field log</summary>
                        <p className="mt-1">{[record.lftOfficerName, record.recordedAt && new Date(record.recordedAt).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' })].filter(Boolean).join(', ')}</p>
                        {Object.entries(record.fieldNotes || {}).filter(([, value]) => value).map(([name, value]) => <p key={name}>{name}: {value}</p>)}
                        {record.remarks && <p>{record.remarks}</p>}</details></li>; })}</ul>}
              </section>
              {currentUser && <AidHistory parcel={parcel} />}
              {currentUser && <FarmerDocuments parcel={parcel.tagNumber} farms={[...new Set([parcel.tagNumber, ...parcels.filter((item) => farmerKey(item) === farmerKey(parcel)).map((item) => item.tagNumber)])].sort()} isAdmin={permissions.isCentralAdmin} />}
              {currentUser && <FarmReports parcel={parcel.tagNumber} />}
              {permissions.isCentralAdmin && <ChangeHistory tag={parcel.tagNumber} />}
              <FarmPlan parcel={parcel} />
            </article>
          )}
        </div>

        {/* Delete Confirmation Banner inside Modal */}
        {confirmDelete && (
          <div className="bg-rose-50 border-t border-b border-rose-200 p-4 shrink-0 animate-in fade-in">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <h4 className="text-xs font-bold text-rose-900">
                  Confirm Delete Farm Registration
                </h4>
                <p className="text-xs text-rose-700 mt-0.5">
                  Are you sure you want to permanently delete registration <strong>{parcel.tagNumber}</strong> for <strong>{formatRegistryName(parcel.raiserName, registryPreferences.uppercaseNames)}</strong>? This action cannot be undone.
                </p>
                {deleteError && <p role="alert" className="mt-2 text-xs font-semibold text-rose-800">{deleteError}</p>}
                <div className="flex items-center gap-2 mt-2.5">
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={async () => {
                      setDeleteError('');
                      setDeleting(true);
                      try {
                        await onDelete?.(parcel.tagNumber);
                        onClose();
                      } catch (error) {
                        setDeleteError(error?.message || 'Unable to delete this farm parcel.');
                      } finally {
                        setDeleting(false);
                      }
                    }}
                    className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-lg transition cursor-pointer shadow-xs"
                  >
                    Yes, Delete Registration
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="px-3.5 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg transition cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Footer Actions */}
        <div className="p-3.5 bg-gov-canvas/60 border-t border-gov-line flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            {onGive && !confirmDelete && <button type="button" onClick={() => { onClose(); onGive(parcel); }} className="gov-btn gov-btn-primary text-xs">Give seed or fertilizer</button>}
            {currentUser && !confirmDelete && <FarmerCardButton parcel={parcel} />}
            {onEdit && permissions.canEditParcels && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEdit(parcel);
                }}
                className="gov-btn gov-btn-secondary text-xs"
              >
                <Edit2 className="w-3.5 h-3.5 text-gov-green" />
                <span>Edit record</span>
              </button>
            )}
            {onDelete && !confirmDelete && permissions.canDeleteParcels && (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="text-xs font-semibold text-rose-700 hover:text-rose-900 hover:underline px-2 py-1 transition cursor-pointer"
                title="Delete this farm registration"
              >
                Delete record
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="gov-btn gov-btn-secondary text-xs"
          >
            Close
          </button>
        </div>
      </div>

      {seasonalModalOpen && (
        <SeasonalProductionModal
          isOpen={seasonalModalOpen}
          onClose={() => {
            setSeasonalModalOpen(false);
            setEditingRecord(null);
          }}
          farmer={parcel}
          existingRecord={editingRecord}
        />
      )}
    </div>
  );
};

export const FarmerDossierModal = ParcelDetailModal;

function ChangeHistory({ tag }: { tag: string }) {
  const [open, setOpen] = useState(false);
  return <details className="no-print rounded-lg border border-gov-line bg-white" onToggle={(event) => setOpen(event.currentTarget.open)}><summary className="cursor-pointer p-4 text-sm font-bold">Who changed this record</summary>{open && <RecordChanges tag={tag} />}</details>;
}
