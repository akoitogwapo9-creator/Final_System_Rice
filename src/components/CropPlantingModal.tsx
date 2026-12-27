import { farmLabel } from '../data/officeRegistry';
import React, { useEffect, useMemo, useState } from 'react';
import { getParcelSeasonOptions, getRecordedCropValue, getSeasonRecord, hasActualProduction, matchesSeasonFilter, normalizeSeasonalRecord, seasonOrder } from '../data/seasonalProduction';
import { FarmParcel, SeasonalProductionRecord } from '../types';
import { dayText, matchesWords } from '../data/aidPriority';
import { useApp } from '../context/AppContext';
import { isUserAuthorizedForBarangay } from '../data/barangays';
import { calculateCropGrowthStage, SEED_TYPE_LABELS } from '../data/riceVarieties';
import { withTimeout } from '../utils/supabaseClient';
import { ManageReferenceModal, ManageType } from './ManageReferenceModal';
import {
  useRegistryFormSchema,
  getParcelCustomFields,
  saveParcelCustomFields
} from '../data/formSchema';
import {
  OfficeCustomFieldsGrid,
  OfficeFieldManageButton,
  OfficeModalHeader,
  OfficeSectionCard,
  OFFICE_INPUT_CLASS,
  OFFICE_LABEL_CLASS,
  OFFICE_SELECT_CLASS,
  mergeCustomFieldValues,
  validateRequiredCustomFields
} from './OfficeFormPrimitives';
import { Save, AlertTriangle, Loader2 } from 'lucide-react';

interface CropPlantingModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved?: (parcel: FarmParcel) => void;
  initialParcel?: FarmParcel | null;
}

const EMPTY_CROP_DATA = {
  breed: '',
  seedType: '',
  purpose: '',
  irrigationAssociation: '',
  sex: '',
  croppingSeason: '',
  plantingDate: '',
  targetYieldMt: ''
};

/** What the form shows for one season. A season that is already recorded opens with its own details. */
function cropFor(parcel: FarmParcel, season: string, blank: typeof EMPTY_CROP_DATA): typeof EMPTY_CROP_DATA {
  const record = season ? getSeasonRecord(parcel, season) : undefined;
  if (!record) return { ...blank, croppingSeason: season };
  const current = matchesSeasonFilter(parcel.croppingSeason || parcel.season || '', season);
  const target = record.targetYieldMt === undefined && current ? parcel.targetYieldMt : record.targetYieldMt;
  return {
    croppingSeason: season,
    breed: getRecordedCropValue(record.seedVariety),
    seedType: getRecordedCropValue(record.seedType),
    purpose: record.ecosystem ?? (current ? parcel.purpose || '' : ''),
    irrigationAssociation: record.irrigationAssociation ?? (current ? parcel.irrigationAssociation || '' : ''),
    sex: record.tenure ?? (current ? parcel.sex || '' : ''),
    plantingDate: record.plantingDate,
    targetYieldMt: target == null ? '' : String(target)
  };
}

/**
 * Municipal Agriculture Office Crop Variety & Planting Schedule Form.
 * Shows the complete office-style crop entry form immediately on open with a
 * clean search + dropdown selector for choosing a registered farmer record.
 */
export const CropPlantingModal: React.FC<CropPlantingModalProps> = ({
  isOpen,
  onClose,
  onSaved,
  initialParcel = null
}) => {
  const {
    currentUser,
    activeSeason,
    parcels,
    updateParcel,
    varieties,
    ecosystems,
    tenures,
    seasons,
    irrigationAssociations
  } = useApp();

  const formSchema = useRegistryFormSchema();
  const [searchQuery, setSearchQuery] = useState('');
  const [cropFilter, setCropFilter] = useState<'' | 'none' | 'some'>('');
  const [selectedParcel, setSelectedParcel] = useState<FarmParcel | null>(null);
  const [manageType, setManageType] = useState<ManageType | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [customValues, setCustomValues] = useState<Record<string, string>>({});

  const plain = (label: string) => label.replace(/^\d+\.\s*/, '');
  const sec3Label =
    formSchema.sections.find((s) => s.id === 'sec-crop')?.label ||
    '3. Variety, Irrigation & Tenure';
  const sec4Label =
    formSchema.sections.find((s) => s.id === 'sec-planting')?.label ||
    '4. Planting Date & Harvest';
  const customCropSections = formSchema.getCustomSections('crop');

  const [cropData, setCropData] = useState(EMPTY_CROP_DATA);

  const populateFromParcel = (parcel: FarmParcel) => {
    const farm = { ...EMPTY_CROP_DATA, purpose: parcel.purpose || parcel.ecosystem || '', irrigationAssociation: parcel.irrigationAssociation || '', sex: parcel.sex || '' };
    const season = getParcelSeasonOptions([parcel], seasons).find((option) => matchesSeasonFilter(option, activeSeason)) || '';
    setCropData(season ? cropFor(parcel, season, farm) : farm);
    setCustomValues(parcel.customFields || getParcelCustomFields(parcel.tagNumber));
  };

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setIsSubmitting(false);
    setSearchQuery(''); setCropFilter('');
    if (initialParcel) {
      setSelectedParcel(initialParcel);
      populateFromParcel(initialParcel);
    } else {
      setSelectedParcel(null);
      setCropData({ ...EMPTY_CROP_DATA });
      setCustomValues({});
    }
  }, [isOpen, initialParcel]);

  const authorizedFarmers = useMemo(() => {
    return parcels.filter((p) => !p.isArchived && isUserAuthorizedForBarangay(currentUser, p.barangay));
  }, [parcels, currentUser]);

  const hasCrop = (p: FarmParcel) => !!(p.plantingDate || p.variety || p.breed || p.seasonalRecords?.length);
  const without = authorizedFarmers.filter((p) => !hasCrop(p)).length;
  const found = useMemo(() => authorizedFarmers.filter((p) => (!cropFilter || (cropFilter === 'some') === hasCrop(p)) && (!searchQuery.trim() || matchesWords(`${p.raiserName} ${p.barangay} ${p.tagNumber} ${p.swineNameOrId || ''}`, searchQuery)))
    .sort((a, b) => a.raiserName.localeCompare(b.raiserName) || farmLabel(a).localeCompare(farmLabel(b), undefined, { numeric: true })), [authorizedFarmers, searchQuery, cropFilter]);

  const handleSelectFarmer = (parcel: FarmParcel) => {
    setSelectedParcel(parcel);
    populateFromParcel(parcel);
    setSearchQuery('');
    setError(null);
  };

  const handleSeasonChange = (season: string) => setCropData((previous) => {
    if (!selectedParcel) return { ...previous, croppingSeason: season };
    const leaving = previous.croppingSeason && getSeasonRecord(selectedParcel, previous.croppingSeason);
    return cropFor(selectedParcel, season, leaving ? { ...EMPTY_CROP_DATA, purpose: previous.purpose, irrigationAssociation: previous.irrigationAssociation, sex: previous.sex } : previous);
  });
  const existing = selectedParcel && cropData.croppingSeason ? getSeasonRecord(selectedParcel, cropData.croppingSeason) : undefined;

  const phenology = useMemo(() => {
    return cropData.plantingDate && cropData.breed
      ? calculateCropGrowthStage(cropData.plantingDate, cropData.breed)
      : null;
  }, [cropData.plantingDate, cropData.breed]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!selectedParcel) {
      setError('Select the farm parcel before saving.');
      return;
    }
    if (!isUserAuthorizedForBarangay(currentUser, selectedParcel.barangay)) {
      setError(`Access Denied: Brgy. ${selectedParcel.barangay} is outside your assigned jurisdiction.`);
      return;
    }
    if (formSchema.isVisible('crop-variety') && formSchema.isRequired('crop-variety') && !cropData.breed) {
      setError(`${formSchema.getLabel('crop-variety', 'Rice / Palay Variety')} is required.`);
      return;
    }
    if (formSchema.isVisible('crop-planting-date') && formSchema.isRequired('crop-planting-date') && !cropData.plantingDate) {
      setError(`${formSchema.getLabel('crop-planting-date', 'Date of Planting / Sowing')} is required.`);
      return;
    }
    const customErr = validateRequiredCustomFields(
      formSchema.getCustomFieldsForTarget('crop'),
      customValues
    );
    if (customErr) {
      setError(customErr);
      return;
    }

    const cropCustomFields = formSchema.getCustomFieldsForTarget('crop');
    const mergedCustomValues = mergeCustomFieldValues(cropCustomFields, customValues, {
      ...getParcelCustomFields(selectedParcel.tagNumber),
      ...(selectedParcel.customFields || {})
    });

    const targetYieldMt = cropData.targetYieldMt.trim() ? Number(cropData.targetYieldMt) : null;
    const latestParcel = parcels.find((parcel) => parcel.tagNumber === selectedParcel.tagNumber) || selectedParcel;
    const existingRecord = cropData.croppingSeason ? getSeasonRecord(latestParcel, cropData.croppingSeason) : undefined;
    const seasonRecord = normalizeSeasonalRecord({
      ...existingRecord,
      id: existingRecord?.id || (cropData.croppingSeason ? undefined : crypto.randomUUID()),
      season: cropData.croppingSeason,
      seedVariety: cropData.breed,
      seedType: cropData.seedType as SeasonalProductionRecord['seedType'],
      plantingDate: cropData.plantingDate,
      estimatedHarvestDate: phenology?.estimatedHarvestDate || '',
      harvestDate: existingRecord?.actualHarvestDate || phenology?.estimatedHarvestDate || '',
      productionStatus: existingRecord && hasActualProduction(existingRecord)
        ? existingRecord.productionStatus
        : cropData.plantingDate ? 'Standing Crop' : 'Not recorded',
      growthStage: phenology?.stage,
      elapsedDas: phenology?.dap,
      maturityPercentage: phenology?.percentageMaturity,
      ecosystem: cropData.purpose,
      tenure: cropData.sex,
      irrigationAssociation: cropData.irrigationAssociation,
      targetYieldMt,
      lftOfficerName: existingRecord?.lftOfficerName || currentUser?.name || ''
    }, selectedParcel.tagNumber);
    const seasonalRecords = [
      seasonRecord,
      ...(latestParcel.seasonalRecords || []).filter((record) =>
        record.id !== seasonRecord.id)
    ].sort((a, b) => seasonOrder(b.season) - seasonOrder(a.season));
    const currentParcelSeason = latestParcel.croppingSeason || latestParcel.season || '';
    const updatesLatestCrop = seasonalRecords[0]?.id === seasonRecord.id &&
      seasonOrder(seasonRecord.season) >= seasonOrder(currentParcelSeason);
    const updatedParcel: Partial<FarmParcel> = {
      seasonalRecords,
      ...updatesLatestCrop && {
        breed: cropData.breed,
        variety: cropData.breed,
        seedType: cropData.seedType,
        croppingSeason: seasonRecord.season,
        season: seasonRecord.season,
        plantingDate: cropData.plantingDate,
        targetYieldMt: targetYieldMt ?? undefined,
        harvestDate: seasonRecord.actualHarvestDate || phenology?.estimatedHarvestDate || '',
        healthStatus: seasonRecord.productionStatus === 'Harvest Completed' ? 'Harvested' : phenology?.stage || 'Not recorded',
        standingCropStage: phenology?.stage || '',
        ageMonths: phenology?.dap || 0,
        irrigationAssociation: cropData.irrigationAssociation,
        sex: cropData.sex,
        tenure: cropData.sex
      },
      customFields: mergedCustomValues
    };

    setIsSubmitting(true);
    try {
      await updateParcel(selectedParcel.tagNumber, updatedParcel);
      saveParcelCustomFields(selectedParcel.tagNumber, mergedCustomValues);
      onClose();
      onSaved?.({ ...latestParcel, ...updatedParcel, harvestDate: seasonRecord.actualHarvestDate || phenology?.estimatedHarvestDate || '' });
    } catch (error) {
      setError(error?.message || 'Unable to save crop and planting details.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <>
      <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
        <div className="easy-form bg-white border border-slate-300 rounded-lg w-full max-w-5xl shadow-xl overflow-hidden flex flex-col my-auto max-h-[95vh] lg:h-[88vh]">
          <OfficeModalHeader
            title="Crop registry"
            subtitle="Choose the farm, then the rice variety and the planting date."
            onClose={onClose}
          />

          <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
            <div className="min-h-0 flex-1 overflow-y-auto bg-slate-100/70 lg:grid lg:grid-cols-[21rem_minmax(0,1fr)] lg:overflow-hidden">
              {error && (
                <div role="alert" className="m-4 mb-0 lg:col-span-2 p-3 bg-red-50 border border-red-300 rounded-md flex items-center gap-2 text-xs text-red-800">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
                  <span>{error}</span>
                </div>
              )}

              {/* The farm on the left, its crop on the right. On a phone they follow each other. */}
              <section aria-label="Which farm?" className="flex min-h-0 flex-col gap-3 border-gov-line bg-white p-4 text-sm max-lg:border-b lg:border-r">
                <h3 className="text-base font-bold">{selectedParcel ? 'Chosen farm' : 'Which farm?'}</h3>
                {selectedParcel ? <>
                  <div className="rounded-lg bg-gov-green-soft p-3"><strong className="block text-base">{selectedParcel.raiserName}</strong><span className="block">{farmLabel(selectedParcel)}, {selectedParcel.barangay}</span><span className="block">{Number(selectedParcel.weightKg || selectedParcel.areaHa || 0).toFixed(2)} ha</span></div>
                  <button type="button" className="gov-btn gov-btn-secondary self-start" onClick={() => { setSelectedParcel(null); setCropData({ ...EMPTY_CROP_DATA }); setCustomValues({}); setError(null); }}>Change farm</button>
                  <div className="max-lg:hidden"><h4 className="font-semibold">Crops recorded here</h4>
                    {selectedParcel.seasonalRecords?.length ? <ul className="mt-1 divide-y divide-gov-line">{selectedParcel.seasonalRecords.slice(0, 6).map((record) => <li key={record.id} className="py-2">{record.season || 'No season'}<span className="block text-gov-muted">{getRecordedCropValue(record.seedVariety) || 'No variety'}{record.plantingDate && `, planted ${dayText(record.plantingDate)}`}</span></li>)}</ul> : <p className="mt-1 text-gov-muted">None yet.</p>}</div>
                </> : <>
                  <label className="block font-semibold">Type the farmer’s name<input type="search" autoFocus value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className={`${OFFICE_INPUT_CLASS} mt-1`} /></label>
                  <div role="group" aria-label="Show farms" className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1">{([['', 'All', authorizedFarmers.length], ['none', 'No crop', without], ['some', 'With crop', authorizedFarmers.length - without]] as const).map(([value, name, total]) =>
                    <button key={name} type="button" aria-pressed={cropFilter === value} onClick={() => setCropFilter(value)} className={`min-h-11 cursor-pointer rounded-md px-1 leading-tight ${cropFilter === value ? 'bg-gov-forest font-bold text-white' : 'hover:bg-white'}`}>{name}<span className="block tabular-nums">{total}</span></button>)}</div>
                  <ul aria-label="Farms" className="max-h-72 min-h-0 flex-1 divide-y divide-gov-line overflow-y-auto rounded-lg border border-gov-line lg:max-h-none">{found.slice(0, 50).map((p) => <li key={p.tagNumber}>
                    <button type="button" onClick={() => handleSelectFarmer(p)} className="w-full cursor-pointer px-3 py-2.5 text-left hover:bg-gov-green-soft"><strong className="block">{p.raiserName}</strong><span className="block">{farmLabel(p)}, {p.barangay}, {Number(p.weightKg || p.areaHa || 0).toFixed(2)} ha</span>
                      <span className={`block ${hasCrop(p) ? 'text-gov-green' : 'text-gov-muted'}`}>{hasCrop(p) ? [getRecordedCropValue(p.variety || p.breed) || 'Crop recorded', p.plantingDate && `planted ${dayText(p.plantingDate)}`].filter(Boolean).join(', ') : 'No crop recorded yet'}</span></button></li>)}
                    {!found.length && <li className="p-3">{authorizedFarmers.length ? 'No farm matches. Check the spelling, or register the farmer first.' : 'No farm is registered yet. Register the farmer and farm first.'}</li>}
                    {found.length > 50 && <li className="p-3 text-gov-muted">{found.length - 50} more. Type the name to find them.</li>}</ul>
                </>}
              </section>

              <div className="min-h-0 space-y-4 p-4 sm:p-5 lg:overflow-y-auto">
              {!selectedParcel && <p className="text-sm font-semibold">Choose a farm first. Then fill in its crop here.</p>}
              {existing && <p role="status" className="rounded-md bg-amber-50 p-3 text-sm text-amber-950">This farm already has a record for this season. Saving will update it.</p>}
              <fieldset disabled={!selectedParcel} className="min-w-0 space-y-4 disabled:opacity-60">
              {/* Section 3: Variety, Irrigation & Tenurial Details */}
              <OfficeSectionCard title={plain(sec3Label)}>
                <div>
                  {formSchema.isVisible('crop-season') && (
                    <div style={{ order: formSchema.getFieldOrder('crop-season') }} className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <label className={OFFICE_LABEL_CLASS}>
                          {formSchema.getLabel('crop-season', 'Cropping Season')}{' '}
                          {formSchema.isRequired('crop-season') && (
                            <span className="text-red-600">*</span>
                          )}
                        </label>
                        <OfficeFieldManageButton onClick={() => setManageType('season')} />
                      </div>
                      <select
                        aria-label={formSchema.getLabel('crop-season', 'Cropping Season')}
                        required={formSchema.isRequired('crop-season')}
                        value={cropData.croppingSeason}
                        onChange={(e) => handleSeasonChange(e.target.value)}
                        className={OFFICE_SELECT_CLASS}
                      >
                        <option value="">Choose, or leave blank</option>
                        {getParcelSeasonOptions(selectedParcel ? [selectedParcel] : [], seasons).map((seas) => (
                          <option key={seas} value={seas}>
                            {seas}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  {formSchema.isVisible('crop-variety') && (
                    <div style={{ order: formSchema.getFieldOrder('crop-variety') }} className="space-y-1 sm:col-span-2">
                      <div className="flex items-center justify-between gap-2">
                        <label className={OFFICE_LABEL_CLASS}>
                          {formSchema.getLabel('crop-variety', 'Rice / Palay Variety')}{' '}
                          {formSchema.isRequired('crop-variety') && (
                            <span className="text-red-600">*</span>
                          )}
                        </label>
                        <OfficeFieldManageButton
                          label="Manage"
                          onClick={() => setManageType('variety')}
                        />
                      </div>
                      <select
                        aria-label={formSchema.getLabel('crop-variety', 'Rice / Palay Variety')}
                        required={formSchema.isRequired('crop-variety')}
                        value={cropData.breed}
                        onChange={(e) => setCropData({ ...cropData, breed: e.target.value })}
                        className={OFFICE_SELECT_CLASS}
                      >
                        <option value="">Choose, or leave blank</option>
                        {cropData.breed && !varieties.some((variety) => variety.name === cropData.breed) && <option>{cropData.breed}</option>}
                        {varieties.map((v) => (
                          <option key={v.name} value={v.name}>
                            {v.name} ({SEED_TYPE_LABELS[v.seedType]})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {formSchema.isVisible('crop-seed-type') && (
                    <div style={{ order: formSchema.getFieldOrder('crop-seed-type') }} className="space-y-1">
                      <label className={OFFICE_LABEL_CLASS}>
                        {formSchema.getLabel('crop-seed-type', 'Seed Type')}{' '}
                        {formSchema.isRequired('crop-seed-type') && (
                          <span className="text-red-600">*</span>
                        )}
                      </label>
                      <select
                        required={formSchema.isRequired('crop-seed-type')}
                        value={cropData.seedType}
                        onChange={(e) => setCropData({ ...cropData, seedType: e.target.value })}
                        className={OFFICE_SELECT_CLASS}
                      >
                        <option value="">Choose, or leave blank</option>
                        <option value="INBRED">Inbred (RCEF)</option>
                        <option value="HYBRID">Hybrid</option>
                        <option value="UNKNOWN">UNKNOWN / Farmer Saved</option>
                      </select>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {formSchema.isVisible('crop-ecosystem') && (
                    <div style={{ order: formSchema.getFieldOrder('crop-ecosystem') }} className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <label className={OFFICE_LABEL_CLASS}>
                          {formSchema.getLabel('crop-ecosystem', 'Agro-Ecosystem / Water Source')}{' '}
                          {formSchema.isRequired('crop-ecosystem') && (
                            <span className="text-red-600">*</span>
                          )}
                        </label>
                        <OfficeFieldManageButton onClick={() => setManageType('ecosystem')} />
                      </div>
                      <select
                        required={formSchema.isRequired('crop-ecosystem')}
                        value={cropData.purpose}
                        onChange={(e) => setCropData({ ...cropData, purpose: e.target.value })}
                        className={OFFICE_SELECT_CLASS}
                      >
                        <option value="">Choose, or leave blank</option>
                        {cropData.purpose && !ecosystems.includes(cropData.purpose) && <option>{cropData.purpose}</option>}
                        {ecosystems.map((eco) => (
                          <option key={eco} value={eco}>
                            {eco}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {formSchema.isVisible('crop-ia') && (
                    <div style={{ order: formSchema.getFieldOrder('crop-ia') }} className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <label className={OFFICE_LABEL_CLASS}>
                          {formSchema.getLabel('crop-ia', 'Irrigation Association (IA)')}{' '}
                          {formSchema.isRequired('crop-ia') && (
                            <span className="text-red-600">*</span>
                          )}
                        </label>
                        <OfficeFieldManageButton
                          onClick={() => setManageType('irrigationAssociation')}
                        />
                      </div>
                      <select
                        required={formSchema.isRequired('crop-ia')}
                        value={cropData.irrigationAssociation}
                        onChange={(e) =>
                          setCropData({ ...cropData, irrigationAssociation: e.target.value })
                        }
                        className={OFFICE_SELECT_CLASS}
                      >
                        <option value="">Choose, or leave blank</option>
                        {cropData.irrigationAssociation && !irrigationAssociations.includes(cropData.irrigationAssociation) && <option>{cropData.irrigationAssociation}</option>}
                        {irrigationAssociations.map((ia) => (
                          <option key={ia} value={ia}>
                            {ia}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {formSchema.isVisible('crop-tenure') && (
                    <div style={{ order: formSchema.getFieldOrder('crop-tenure') }} className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <label className={OFFICE_LABEL_CLASS}>
                          {formSchema.getLabel('crop-tenure', 'Tenurial Status')}{' '}
                          {formSchema.isRequired('crop-tenure') && (
                            <span className="text-red-600">*</span>
                          )}
                        </label>
                        <OfficeFieldManageButton onClick={() => setManageType('tenure')} />
                      </div>
                      <select
                        required={formSchema.isRequired('crop-tenure')}
                        value={cropData.sex}
                        onChange={(e) => setCropData({ ...cropData, sex: e.target.value })}
                        className={OFFICE_SELECT_CLASS}
                      >
                        <option value="">Choose, or leave blank</option>
                        {cropData.sex && !tenures.includes(cropData.sex) && <option>{cropData.sex}</option>}
                        {tenures.map((ten) => (
                          <option key={ten} value={ten}>
                            {ten}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}


                </div>

                <OfficeCustomFieldsGrid
                  fields={formSchema.getCustomFieldsForSection(sec3Label)}
                  values={customValues}
                  onChange={(fieldId, value) =>
                    setCustomValues((prev) => ({ ...prev, [fieldId]: value }))
                  }
                />
              </OfficeSectionCard>

              {/* Section 4: Planting Schedule & Automated Phenology Summary */}
              <OfficeSectionCard title={plain(sec4Label)}>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {formSchema.isVisible('crop-planting-date') && (
                    <div style={{ order: formSchema.getFieldOrder('crop-planting-date') }} className="space-y-1">
                      <label className={OFFICE_LABEL_CLASS}>
                        {formSchema.getLabel('crop-planting-date', 'Date of Planting / Sowing')}{' '}
                        {formSchema.isRequired('crop-planting-date') && (
                          <span className="text-red-600">*</span>
                        )}
                      </label>
                      <input
                        type="date"
                        required={formSchema.isRequired('crop-planting-date')}
                        value={cropData.plantingDate}
                        onChange={(e) => setCropData({ ...cropData, plantingDate: e.target.value })}
                        className={`${OFFICE_INPUT_CLASS} font-medium`}
                      />
                    </div>
                  )}

                  {formSchema.isVisible('crop-target-yield') && (
                    <div style={{ order: formSchema.getFieldOrder('crop-target-yield') }} className="space-y-1">
                      <label className={OFFICE_LABEL_CLASS}>
                        {formSchema.getLabel('crop-target-yield', 'Target Yield (Metric Tons)')}{' '}
                        {formSchema.isRequired('crop-target-yield') && (
                          <span className="text-red-600">*</span>
                        )}
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        required={formSchema.isRequired('crop-target-yield')}
                        placeholder="N/A"
                        value={cropData.targetYieldMt}
                        onChange={(e) =>
                          setCropData({ ...cropData, targetYieldMt: e.target.value })
                        }
                        className={`${OFFICE_INPUT_CLASS} font-medium`}
                      />
                    </div>
                  )}
                </div>

                {formSchema.isVisible('crop-phenology') && phenology && (
                  <div className="bg-slate-50 border border-slate-200 rounded-md p-3 space-y-2.5">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[11px]">
                      <div>
                        <span className="text-slate-500 block">Crop Stage</span>
                        <span className="font-bold text-slate-900">{phenology.stage}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Days After Sowing</span>
                        <span className="font-bold text-slate-900">
                          {phenology.dap} DAS ({phenology.percentageMaturity}%)
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Growth Phase</span>
                        <span className="font-semibold text-slate-800">{phenology.phase}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Est. Harvest Date</span>
                        <span className="font-bold text-emerald-800">
                          {phenology.estimatedHarvestDate} ({phenology.maturityDays} days)
                        </span>
                      </div>
                    </div>

                    <div className="w-full bg-slate-200 rounded-full h-1.5 overflow-hidden">
                      <div
                        className="bg-emerald-700 h-1.5 rounded-full transition-all duration-300"
                        style={{ width: `${phenology.percentageMaturity}%` }}
                      />
                    </div>

                    <p className="text-[11px] text-slate-600">{phenology.description}</p>
                  </div>
                )}

                <OfficeCustomFieldsGrid
                  fields={formSchema.getCustomFieldsForSection(sec4Label)}
                  values={customValues}
                  onChange={(fieldId, value) =>
                    setCustomValues((prev) => ({ ...prev, [fieldId]: value }))
                  }
                />
              </OfficeSectionCard>

              {customCropSections.map((sec) => {
                const secFields = formSchema.getCustomFieldsForSection(sec.label);
                if (secFields.length === 0) return null;
                return (
                  <OfficeSectionCard key={sec.id} title={sec.label}>
                    <OfficeCustomFieldsGrid
                      fields={secFields}
                      values={customValues}
                      onChange={(fieldId, value) =>
                        setCustomValues((prev) => ({ ...prev, [fieldId]: value }))
                      }
                    />
                  </OfficeSectionCard>
                );
              })}
              </fieldset>
              </div>
            </div>

            {/* Footer */}
            <div className="bg-slate-50 px-5 py-3 border-t border-slate-200 flex items-center justify-between gap-3 flex-wrap shrink-0">
              <span className="text-[11px] font-medium text-slate-600">
                {selectedParcel
                  ? `${selectedParcel.raiserName}, ${farmLabel(selectedParcel)}`
                  : 'Choose a farm first'}
              </span>

              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 bg-white hover:bg-slate-100 text-slate-700 rounded-md text-xs font-semibold border border-slate-300 transition cursor-pointer"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={!selectedParcel || isSubmitting}
                  className={`px-4 py-2 rounded-md text-xs font-semibold transition flex items-center gap-2 ${
                    !selectedParcel || isSubmitting
                      ? 'bg-slate-300 text-slate-500 cursor-not-allowed'
                      : 'bg-emerald-800 hover:bg-emerald-900 text-white cursor-pointer'
                  }`}
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-3.5 h-3.5" />
                      <span>Save crop</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>

      {manageType && (
        <ManageReferenceModal
          isOpen={!!manageType}
          onClose={() => setManageType(null)}
          type={manageType}
          onSelect={(val) => {
            if (manageType === 'variety') setCropData((p) => ({ ...p, breed: val }));
            else if (manageType === 'ecosystem') setCropData((p) => ({ ...p, purpose: val }));
            else if (manageType === 'tenure') setCropData((p) => ({ ...p, sex: val }));
            else if (manageType === 'season') handleSeasonChange(val);
            else if (manageType === 'irrigationAssociation')
              setCropData((p) => ({ ...p, irrigationAssociation: val }));
          }}
        />
      )}
    </>
  );
};
