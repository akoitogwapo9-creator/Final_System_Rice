import React, { useState, useEffect, useMemo } from 'react';
import { FarmParcel, SeasonalProductionRecord } from '../types';
import { useApp } from '../context/AppContext';
import { DEFAULT_BAG_PRICE, grossForBags } from '../data/harvestPrice';
import { computeEstimatedHarvestDate, computeYieldMtPerHa, getParcelSeasonOptions, getRecordedCropValue, getSeasonRecord, matchesSeasonFilter } from '../data/seasonalProduction';
import { calculateCropGrowthStage, SEED_TYPE_LABELS } from '../data/riceVarieties';
import {
  X,
  Save,
  Calendar,
  Wheat,
  Scale,
  Sparkles,
  AlertCircle,
  Clock,
  User,
  CheckCircle2,
  Trash2
} from 'lucide-react';

interface SeasonalProductionModalProps {
  isOpen: boolean;
  onClose: () => void;
  farmer: FarmParcel;
  existingRecord?: SeasonalProductionRecord | null;
  defaultSeason?: string;
}

export const SeasonalProductionModal: React.FC<SeasonalProductionModalProps> = ({
  isOpen,
  onClose,
  farmer,
  existingRecord,
  defaultSeason
}) => {
  const {
    varieties,
    seasons,
    activeSeason,
    addSeasonalRecord,
    updateSeasonalRecord,
    deleteSeasonalRecord,
    currentUser
  } = useApp();

  const draftEdited = React.useRef(false);
  const initialSeason = existingRecord?.season ?? (defaultSeason || activeSeason);
  const seasonOptions = getParcelSeasonOptions([farmer], seasons);
  const resolveSeason = (value: string) => value ? seasonOptions.find((season) => matchesSeasonFilter(value, season)) || value : '';
  const [selectedSeason, setSelectedSeason] = useState<string>(
    resolveSeason(initialSeason)
  );
  const [seedVariety, setSeedVariety] = useState<string>(
    getRecordedCropValue(existingRecord?.seedVariety ?? farmer.breed)
  );
  const [seedType, setSeedType] = useState<SeasonalProductionRecord['seedType']>(
    existingRecord?.seedType ?? (getRecordedCropValue(farmer.seedType) as SeasonalProductionRecord['seedType'])
  );
  const [plantingDate, setPlantingDate] = useState<string>(
    existingRecord?.plantingDate ?? (farmer.plantingDate || '')
  );
  const [estimatedHarvestDate, setEstimatedHarvestDate] = useState<string>(
    existingRecord?.estimatedHarvestDate || ''
  );
  const [actualHarvestDate, setActualHarvestDate] = useState<string>(
    existingRecord?.actualHarvestDate || ''
  );
  const [actualVolumeMt, setActualVolumeMt] = useState<number>(
    existingRecord?.actualProductionVolumeMt ?? 0
  );
  const [productionStatus, setProductionStatus] = useState<
    'Standing Crop' | 'Harvest Completed' | 'Crop Failure / Damaged' | 'Not recorded'
  >(existingRecord?.productionStatus || 'Standing Crop');
  const [notes,setNotes] = useState<Record<string,string>>({});
  const [remarks, setRemarks] = useState<string>(
    existingRecord?.remarks || ''
  );

  const seasonRecord = getSeasonRecord(farmer, selectedSeason);
  const [harvestedAreaHa, setHarvestedAreaHa] = useState(
    existingRecord?.harvestedAreaHa ?? farmer.areaHa ?? farmer.weightKg
  );
  const matchedVariety = varieties.find((variety) => variety.name.toLowerCase() === seedVariety.toLowerCase());

  // When seed variety changes, sync seed type and re-estimate harvest date
  const handleVarietyChange = (vName: string) => {
    setSeedVariety(vName);
    const matched = varieties.find((v) => v.name.toLowerCase() === vName.toLowerCase());
    if (matched) {
      setSeedType(matched.seedType);
      if (plantingDate) {
        setEstimatedHarvestDate(computeEstimatedHarvestDate(plantingDate, vName));
      }
    }
  };

  // Live growth stage calculation
  const growth = useMemo(() => {
    return calculateCropGrowthStage(plantingDate, seedVariety);
  }, [plantingDate, seedVariety]);

  // Computed Yield in MT/ha
  const computedYield = useMemo(() => {
    return computeYieldMtPerHa(actualVolumeMt, harvestedAreaHa);
  }, [actualVolumeMt, harvestedAreaHa]);

  // Computed 50-kg cavan / bags
  const computedBags = useMemo(() => {
    return Math.max(0, Math.round(actualVolumeMt * 20));
  }, [actualVolumeMt]);
  const [priceInput, setPriceInput] = useState(String(existingRecord?.pricePerBag ?? DEFAULT_BAG_PRICE));
  const pricePerBag = Number(priceInput);
  const validPrice = /^\d+(?:\.\d{1,2})?$/.test(priceInput) && pricePerBag > 0 && Number.isSafeInteger(Math.round(pricePerBag * 100));
  const estimatedGross = grossForBags(computedBags, pricePerBag);

  useEffect(() => {
    if (!isOpen) draftEdited.current = false;
    else if (!draftEdited.current) setSelectedSeason(resolveSeason(initialSeason));
  }, [initialSeason, farmer.tagNumber, isOpen]);

  useEffect(() => {
    if (!isOpen || draftEdited.current) return;
    const record = seasonRecord || (existingRecord && matchesSeasonFilter(existingRecord.season, selectedSeason) ? existingRecord : undefined);
    const hasLegacyCrop = matchesSeasonFilter(farmer.croppingSeason || farmer.season, selectedSeason) && Boolean(farmer.plantingDate);
    const name = getRecordedCropValue(record?.seedVariety ?? (hasLegacyCrop ? farmer.breed : ''));
    const variety = varieties.find((item) => item.name.toLowerCase() === name.toLowerCase());
    const date = record?.plantingDate || (hasLegacyCrop ? farmer.plantingDate : '') || '';
    setSeedVariety(variety?.name || name);
    setSeedType(record?.seedType ?? (hasLegacyCrop ? farmer.seedType as SeasonalProductionRecord['seedType'] : '') ?? '');
    setPlantingDate(date);
    setEstimatedHarvestDate(record?.estimatedHarvestDate || (name ? computeEstimatedHarvestDate(date, name) : ''));
    setActualHarvestDate(record?.actualHarvestDate || '');
    setPriceInput(String(record?.pricePerBag ?? DEFAULT_BAG_PRICE));
    setActualVolumeMt(record?.actualProductionVolumeMt ?? 0);
    setHarvestedAreaHa(record?.harvestedAreaHa ?? farmer.areaHa ?? farmer.weightKg);
    setProductionStatus(record?.productionStatus || 'Standing Crop');
    setNotes(record?.fieldNotes || {});
    setRemarks(record?.remarks || '');
  }, [selectedSeason, seasonRecord, existingRecord, isOpen, farmer, currentUser, varieties]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (!validPrice) return;
    const recordPayload = {
      pricePerBag,
      season: selectedSeason,
      seedVariety,
      seedType,
      plantingDate,
      estimatedHarvestDate: estimatedHarvestDate || (seedVariety ? computeEstimatedHarvestDate(plantingDate, seedVariety) : ''),
      actualHarvestDate: actualHarvestDate || undefined,
      harvestDate: actualHarvestDate || estimatedHarvestDate,
      grossIncome: estimatedGross,
      recordedAt: new Date().toISOString(),
      harvestedAreaHa,
      actualProductionVolumeMt: Number(actualVolumeMt) || 0,
      actualProductionBags: computedBags,
      yieldMtPerHa: computedYield,
      productionStatus,
      growthStage: growth.stage,
      elapsedDas: growth.dap,
      maturityPercentage: growth.percentageMaturity,
      lftOfficerName: currentUser?.name || seasonRecord?.lftOfficerName || '',
      fieldNotes: notes,
      remarks
    };

    if (seasonRecord) {
      updateSeasonalRecord(farmer.tagNumber, seasonRecord.id, recordPayload);
    } else {
      addSeasonalRecord(farmer.tagNumber, recordPayload);
    }

    onClose();
  };

  const handleDelete = () => {
    if (seasonRecord && confirm(`Delete seasonal record for ${seasonRecord.season}?`)) {
      deleteSeasonalRecord(farmer.tagNumber, seasonRecord.id);
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <div role="dialog" aria-modal="true" aria-label="Record Seasonal Rice Production"
      onClick={(event) => event.stopPropagation()}
      onChangeCapture={(event) => {
        if (event.target instanceof HTMLElement && !event.target.hasAttribute('data-season-picker')) draftEdited.current = true;
      }}
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-in fade-in duration-150">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-2xl shadow-2xl overflow-hidden flex flex-col my-auto max-h-[95vh]">
        {/* Header */}
        <div className="bg-emerald-800 text-white px-5 py-3.5 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-700/80 flex items-center justify-center text-amber-300">
              <Wheat className="w-4 h-4" />
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-200 block">
                Seasonal Production Record
              </span>
              <h3 className="text-sm sm:text-base font-black leading-tight">
                {seasonRecord ? 'Update Seasonal Production Record' : 'Record Seasonal Rice Production'}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-emerald-700 text-emerald-200 hover:text-white flex items-center justify-center transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Farmer Master Profile Summary Card */}
        <div className="bg-slate-50 border-b border-slate-200 px-5 py-3 text-xs flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div>
            <span className="text-[10.5px] text-slate-500 font-bold block">FARMER PROFILE (MASTER)</span>
            <span className="font-extrabold text-slate-900 text-sm">{farmer.raiserName}</span>
            <span className="text-slate-500 text-[11px] ml-1.5 font-mono">({farmer.swineNameOrId || farmer.tagNumber})</span>
          </div>
          <div className="flex items-center gap-2 font-medium text-slate-600">
            <span className="bg-white px-2 py-0.5 rounded-md border border-slate-200 font-bold text-slate-800">
              Brgy. {farmer.barangay}
            </span>
            <span className="bg-emerald-100 text-emerald-900 px-2 py-0.5 rounded-md font-bold">
              {farmer.weightKg} Hectares
            </span>
            <span className="bg-sky-50 text-sky-800 px-2 py-0.5 rounded-md border border-sky-200 font-medium">
              {getRecordedCropValue(farmer.sex) || 'N/A'}
            </span>
          </div>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
          <div className="p-5 overflow-y-auto space-y-4 flex-1">
            {/* 1. Cropping Season Selector (Twice a Year) */}
            <div className="space-y-1.5">
              <label className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-emerald-700" />
                <span>Active Rice Cropping Season (Twice a Year)</span>
                <span className="text-red-500">*</span>
              </label>
              <select
                data-season-picker value={selectedSeason}
                onChange={(e) => {
                  const next = e.target.value;
                  if (draftEdited.current && !window.confirm('Switch seasons and discard unsaved changes?')) return;
                  draftEdited.current = false;
                  setSelectedSeason(next);
                }}
                className="w-full px-3.5 py-2.5 bg-emerald-50/50 border border-emerald-300 rounded-xl text-xs text-slate-900 font-black focus:ring-2 focus:ring-emerald-600 cursor-pointer shadow-2xs"
              >
                <option value="">-- Select / N/A --</option>
                {seasonOptions.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            {/* 2. Seed Variety & Seed Type */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-700">
                  Seed Variety Planted <span className="text-red-500">*</span>
                </label>
                <select
                  value={seedVariety}
                  onChange={(e) => handleVarietyChange(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 font-bold focus:ring-2 focus:ring-emerald-600 cursor-pointer"
                >
                  <option value="">-- Select / N/A --</option>
                  {seedVariety && !matchedVariety && <option>{seedVariety}</option>}
                  {varieties.map((v) => (
                    <option key={v.name} value={v.name}>
                      {v.name} ({SEED_TYPE_LABELS[v.seedType]})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-700">Seed Category</label>
                <select
                  value={seedType}
                  onChange={(e) => setSeedType(e.target.value as SeasonalProductionRecord['seedType'])}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 font-semibold focus:ring-2 focus:ring-emerald-600 cursor-pointer"
                >
                  <option value="">-- Select / N/A --</option>
                  <option value="INBRED">Inbred (RCEF)</option>
                  <option value="HYBRID">Hybrid</option>
                  <option value="UNKNOWN">UNKNOWN / Farmer-Saved Seeds</option>
                </select>
              </div>
            </div>

            <label className="block space-y-1 text-[11px] font-bold text-slate-700">
              <span>Harvested Area (ha)</span>
              <input
                type="number"
                min="0.01"
                step="any"
                required
                value={harvestedAreaHa || ''}
                onChange={(event) => setHarvestedAreaHa(Number(event.target.value))}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
            </label>

            {/* 3. Planting Date & Estimated Harvest Date */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-700">
                  Date of Planting / Sowing <span className="text-red-500">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={plantingDate}
                  onChange={(e) => {
                    setPlantingDate(e.target.value);
                    setEstimatedHarvestDate(computeEstimatedHarvestDate(e.target.value, seedVariety));
                  }}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 font-bold focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold text-slate-700">
                    Estimated Harvest Date
                  </label>
                  <span className="text-[10px] text-emerald-700 font-semibold">Auto-Computed</span>
                </div>
                <input
                  type="date"
                  value={growth.estimatedHarvestDate ? estimatedHarvestDate : ''}
                  onChange={(e) => setEstimatedHarvestDate(e.target.value)}
                  className="w-full px-3 py-2 bg-emerald-50/40 border border-emerald-200 rounded-xl text-xs text-emerald-950 font-bold focus:ring-2 focus:ring-emerald-600"
                />
              </div>
            </div>

            {/* Live Phenology Banner */}
            <div className="bg-emerald-50/60 border border-emerald-200 rounded-xl p-3 text-xs flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
                <div>
                  <span className="font-bold text-slate-800">Growth Stage: </span>
                  <span className="font-extrabold text-emerald-800">{growth.stage}</span>
                </div>
              </div>
              <div className="font-mono text-[11px] text-slate-600">
                {growth.dap === 0 && growth.stage !== 'Newly Planted' ? growth.description : <><strong>{growth.dap} DAS</strong> ({growth.percentageMaturity}% Maturity)</>}
              </div>
            </div>

            {/* 4. Actual Production Volume & Yield Computation */}
            <div className="bg-amber-50/50 border border-amber-200/90 rounded-2xl p-3.5 space-y-3">
              <div className="flex items-center justify-between pb-1 border-b border-amber-200/70">
                <div className="flex items-center gap-1.5 text-xs font-black uppercase text-amber-950">
                  <Scale className="w-3.5 h-3.5 text-amber-700" />
                  <span>Production Harvest &amp; Yield Metrics</span>
                </div>
                <span className="text-[10.5px] font-bold text-amber-800">
                  Parcel Hectarage: <strong>{farmer.weightKg} ha</strong>
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-700">
                    Actual Volume (Metric Tons) <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={productionStatus==='Harvest Completed' ? '0.01' : '0'}
                    required
                    value={actualVolumeMt}
                    onChange={(e) => setActualVolumeMt(Number(e.target.value))}
                    placeholder="e.g. 5.80"
                    className="w-full px-3 py-2 bg-white border border-amber-300 rounded-xl text-xs text-slate-900 font-extrabold focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-700">
                    Equivalent in 50-kg Bags
                  </label>
                  <input
                    type="text"
                    disabled
                    value={`${computedBags} Bags (Cavans)`}
                    className="w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded-xl text-xs text-slate-700 font-mono font-bold cursor-not-allowed"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-700">
                    Calculated Yield (MT/ha)
                  </label>
                  <div className="w-full px-3 py-2 bg-emerald-100/70 border border-emerald-300 rounded-xl text-xs text-emerald-950 font-black font-mono">
                    {computedYield} MT / ha
                  </div>
                  {computedYield > 12 && <p role="alert" className="text-[11px] text-amber-800">Unusually high. Check that the volume is in metric tons and the area is right.</p>}
                </div>
                <div className="col-span-full flex flex-wrap items-center justify-between gap-2 border-t border-amber-200 pt-3">
                  <label className="text-xs font-bold text-slate-800">
                    Price per 50-kg bag (₱)
                    <input type="text" inputMode="decimal" required value={priceInput}
                      onChange={e=>setPriceInput(e.target.value)} aria-invalid={!validPrice}
                      className="mt-1 block w-44 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-emerald-600" />
                    {!validPrice && <span role="alert" className="block mt-1 text-red-700">Enter a positive price with up to 2 decimal places.</span>}
                  </label>
                  <div><strong className="text-sm text-slate-900">Estimated Gross Income</strong>
                    <p className="text-xs text-slate-600">{validPrice && <>{computedBags.toLocaleString()} bags × ₱{pricePerBag.toLocaleString('en-PH',{minimumFractionDigits:2})} · </>}Before expenses</p>
                  </div>
                  <output className="text-xl font-bold text-emerald-800">{!validPrice ? '—' : estimatedGross.toLocaleString('en-PH',{style:'currency',currency:'PHP'})}</output>
                </div>
              </div>
            </div>

            {/* 5. Production Status & Actual Harvest Date */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-700">Production Status</label>
                <select
                  value={productionStatus}
                  onChange={(e) => setProductionStatus(e.target.value as any)}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 font-bold focus:ring-2 focus:ring-emerald-600 cursor-pointer"
                >
                  <option value="Standing Crop">Standing Crop (Active Tillering / Maturing)</option>
                  <option value="Harvest Completed">Harvest Completed (Yield Recorded)</option>
                  <option value="Crop Failure / Damaged">Crop Failure / Damaged (Flood / Pests)</option>
                  <option value="Not recorded">Not recorded</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-700">
                  Actual Harvest Date (If Completed)
                </label>
                <input
                  type="date"
                  required={productionStatus==='Harvest Completed'}
                  min={plantingDate || undefined}
                  value={actualHarvestDate}
                  onChange={(e) => setActualHarvestDate(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:ring-2 focus:ring-emerald-600"
                />
              </div>
            </div>

            <fieldset className="grid gap-3 sm:grid-cols-2">
              <legend className="font-bold text-sm mb-2">Field observations and inputs</legend>
              {['Seedlings (count)','Seed used (kg)','Fertilizer product','Fertilizer (kg)','Before harvest','After harvest','Damage or yield explanation','Golden kuhol damage (%)','Soil test result','Pest or disease seen','Pest severity','Pesticide used'].map((label,i)=>
                <label key={label} className="text-xs font-semibold">{label}
                  <input className="block w-full rounded-lg border border-slate-300 p-2 mt-1" type={[0,1,3,7].includes(i)?'number':'text'}
                    min="0" max={i===7?100:undefined} step={i===0?1:'any'} maxLength={250} value={notes[label]??''}
                    required={i===6 && productionStatus==='Crop Failure / Damaged'}
                    onChange={e=>setNotes({...notes,[label]:e.target.value})}/>
                </label>)}
            </fieldset>
            <div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-700">
                  Seasonal Agronomic Remarks
                </label>
                <input
                  type="text"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="e.g. Good irrigation, minimal leaf folder"
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:ring-2 focus:ring-emerald-600"
                />
              </div>
            </div>
          </div>

          {/* Footer Actions */}
          <div className="bg-white px-5 py-3 border-t border-slate-200 flex items-center justify-between shrink-0">
            <div>
              {seasonRecord && (
                <button
                  type="button"
                  onClick={handleDelete}
                  className="px-3 py-2 text-red-600 hover:bg-red-50 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Record</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 bg-white hover:bg-slate-100 text-slate-700 rounded-xl text-xs font-bold border border-slate-200 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer shadow-sm"
              >
                <Save className="w-4 h-4" />
                <span>Save Seasonal Record</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
