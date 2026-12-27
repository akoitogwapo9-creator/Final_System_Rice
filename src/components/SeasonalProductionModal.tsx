import React, { useState, useEffect, useMemo } from 'react';
import { FarmParcel, SeasonalProductionRecord } from '../types';
import { useApp } from '../context/AppContext';
import { DEFAULT_BAG_PRICE, grossForBags } from '../data/harvestPrice';
import { computeEstimatedHarvestDate, computeYieldMtPerHa, getParcelSeasonOptions, getRecordedCropValue, getSeasonRecord, matchesSeasonFilter } from '../data/seasonalProduction';
import { calculateCropGrowthStage, SEED_TYPE_LABELS } from '../data/riceVarieties';
import { X } from 'lucide-react';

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

  // While the crop still stands there is no harvest to write. Anything already recorded, or needing a fix, stays in view.
  const showHarvest = productionStatus !== 'Standing Crop' || actualVolumeMt > 0 || Boolean(actualHarvestDate) || !validPrice || !harvestedAreaHa;
  const areaText = Number(farmer.areaHa ?? farmer.weightKg) || '';
  const field = 'mt-1 block w-full rounded-lg border border-gov-line bg-white px-3 py-2.5 text-sm font-normal text-gov-ink';
  const note = (label: string) => { const number = ['Seedlings (count)', 'Seed used (kg)', 'Fertilizer (kg)', 'Golden kuhol damage (%)'].includes(label);
    return <label key={label} className="font-semibold">{label === 'Damage or yield explanation' && productionStatus === 'Crop Failure / Damaged' ? 'What damaged the crop?' : label}
      <input className={field} type={number ? 'number' : 'text'} min="0" max={label === 'Golden kuhol damage (%)' ? 100 : undefined} step={label === 'Seedlings (count)' ? 1 : 'any'} maxLength={250} value={notes[label] ?? ''}
        required={label === 'Damage or yield explanation' && productionStatus === 'Crop Failure / Damaged'} onChange={(event) => setNotes({ ...notes, [label]: event.target.value })} /></label>; };
  const failed = productionStatus === 'Crop Failure / Damaged';
  const noteNames = ['Seedlings (count)', 'Seed used (kg)', 'Fertilizer product', 'Fertilizer (kg)', 'Before harvest', 'After harvest', 'Damage or yield explanation', 'Golden kuhol damage (%)', 'Soil test result', 'Pest or disease seen', 'Pest severity', 'Pesticide used'].filter((label) => !failed || label !== 'Damage or yield explanation');

  return (
    <div role="dialog" aria-modal="true" aria-label="Crop and harvest of this farm"
      onClick={(event) => event.stopPropagation()}
      onChangeCapture={(event) => {
        if (event.target instanceof HTMLElement && !event.target.hasAttribute('data-season-picker')) draftEdited.current = true;
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 sm:p-4">
      <div className="flex max-h-[94dvh] w-full max-w-2xl flex-col overflow-hidden rounded-xl bg-white text-sm text-gov-ink shadow-2xl">
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-gov-line px-5 py-4">
          <div><h3 className="text-lg font-bold">{seasonRecord ? 'Update the crop and harvest' : 'Add a crop and harvest'}</h3>
            <p className="text-gov-muted">{farmer.raiserName}, {farmer.barangay}{areaText && `, ${areaText} ha`}</p></div>
          <button type="button" aria-label="Close" onClick={onClose} className="grid min-h-11 min-w-11 cursor-pointer place-items-center rounded-lg hover:bg-gov-green-soft"><X className="h-5 w-5" /></button>
        </div>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-6 overflow-y-auto p-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="font-semibold">Season
                <select data-season-picker required value={selectedSeason} className={field}
                  onChange={(e) => {
                    const next = e.target.value;
                    if (draftEdited.current && !window.confirm('Switch seasons and discard unsaved changes?')) return;
                    draftEdited.current = false;
                    setSelectedSeason(next);
                  }}>
                  <option value="">Choose a season</option>
                  {seasonOptions.map((s) => <option key={s} value={s}>{s}</option>)}
                </select></label>
              <label className="font-semibold">How is the crop now?
                <select value={productionStatus} onChange={(e) => setProductionStatus(e.target.value as typeof productionStatus)} className={field}>
                  <option value="Standing Crop">Still growing</option>
                  <option value="Harvest Completed">Already harvested</option>
                  <option value="Crop Failure / Damaged">Damaged or lost</option>
                  <option value="Not recorded">Not recorded</option>
                </select></label>
              <label className="font-semibold">Rice variety
                <select value={seedVariety} onChange={(e) => handleVarietyChange(e.target.value)} className={field}>
                  <option value="">Not recorded</option>
                  {seedVariety && !matchedVariety && <option>{seedVariety}</option>}
                  {varieties.map((v) => <option key={v.name} value={v.name}>{v.name} ({SEED_TYPE_LABELS[v.seedType]})</option>)}
                </select></label>
              <label className="font-semibold">Kind of seed
                <select value={seedType} onChange={(e) => setSeedType(e.target.value as SeasonalProductionRecord['seedType'])} className={field}>
                  <option value="">Not recorded</option>
                  <option value="INBRED">Inbred</option>
                  <option value="HYBRID">Hybrid</option>
                  <option value="UNKNOWN">Farmer’s own seed or unknown</option>
                </select></label>
              <label className="font-semibold">Date planted
                <input type="date" required value={plantingDate} className={field}
                  onChange={(e) => { setPlantingDate(e.target.value); setEstimatedHarvestDate(computeEstimatedHarvestDate(e.target.value, seedVariety)); }} /></label>
              <label className="font-semibold">Expected harvest
                <input type="date" value={growth.estimatedHarvestDate ? estimatedHarvestDate : ''} onChange={(e) => setEstimatedHarvestDate(e.target.value)} className={field} />
                <span className="mt-1 block font-normal text-gov-muted">Filled in from the variety and date planted. You can change it.</span></label>
            </div>
            {productionStatus === 'Standing Crop' && plantingDate && <p className="rounded-lg bg-gov-green-soft p-3">Crop stage: <strong>{growth.stage}</strong>. {growth.dap === 0 && growth.stage !== 'Newly Planted' ? growth.description : `${growth.dap} days since planting.`}</p>}
            {failed && note('Damage or yield explanation')}

            {showHarvest && <fieldset className="border-t border-gov-line pt-5"><legend className="sr-only">Harvest</legend><h4 className="mb-3 text-base font-bold">Harvest</h4>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="font-semibold">Date harvested
                  <input type="date" required={productionStatus === 'Harvest Completed'} min={plantingDate || undefined} value={actualHarvestDate} onChange={(e) => setActualHarvestDate(e.target.value)} className={field} /></label>
                <label className="font-semibold">Area harvested, in hectares
                  <input type="number" min="0.01" step="any" required value={harvestedAreaHa || ''} onChange={(event) => setHarvestedAreaHa(Number(event.target.value))} className={field} /></label>
                <label className="font-semibold">Number of 50-kg bags
                  <input type="number" min={productionStatus === 'Harvest Completed' ? '1' : '0'} step="any" inputMode="decimal" value={actualVolumeMt ? Number((actualVolumeMt * 20).toFixed(4)) : ''} onChange={(e) => setActualVolumeMt(Number(e.target.value) / 20)} className={field} /></label>
                <label className="font-semibold">Or the weight in metric tons
                  <input type="number" step="any" min={productionStatus === 'Harvest Completed' ? '0.01' : '0'} required={productionStatus === 'Harvest Completed'} value={actualVolumeMt || ''} onChange={(e) => setActualVolumeMt(Number(e.target.value))} className={field} />
                  <span className="mt-1 block font-normal text-gov-muted">Fill in one. The other follows.</span></label>
                <label className="font-semibold">Price of one 50-kg bag, in pesos
                  <input type="text" inputMode="decimal" required value={priceInput} onChange={(e) => setPriceInput(e.target.value)} aria-invalid={!validPrice} className={field} />
                  {!validPrice && <span role="alert" className="mt-1 block text-red-800">Enter a price above zero, with up to 2 decimal places.</span>}</label>
              </div>
              {actualVolumeMt > 0 && <dl className="mt-4 grid grid-cols-2 gap-4 rounded-lg bg-gov-green-soft p-4">
                <div><dt>Harvest per hectare</dt><dd className="text-lg font-bold">{computedYield} MT</dd></div>
                <div><dt>Income before expenses</dt><dd className="text-lg font-bold">{!validPrice ? 'Check the price' : estimatedGross.toLocaleString('en-PH', { style: 'currency', currency: 'PHP' })}</dd></div></dl>}
              {computedYield > 12 && <p role="alert" className="mt-2 rounded-lg bg-amber-50 p-3 text-amber-950">This harvest is unusually high. Check the weight and the area.</p>}
            </fieldset>}

            <details className="border-t border-gov-line pt-4"><summary className="cursor-pointer font-semibold text-gov-green">More field notes, if you have them</summary>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">{noteNames.map(note)}
                <label className="font-semibold sm:col-span-2">Other notes
                  <input type="text" value={remarks} onChange={(e) => setRemarks(e.target.value)} className={field} /></label></div></details>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-gov-line px-5 py-3">
            {seasonRecord && <button type="button" onClick={handleDelete} className="mr-auto min-h-11 cursor-pointer font-semibold text-red-800 underline">Delete this season</button>}
            <button type="button" onClick={onClose} className="gov-btn gov-btn-secondary ml-auto min-h-11">Cancel</button>
            <button type="submit" className="gov-btn gov-btn-primary min-h-11">Save</button>
          </div>
        </form>
      </div>
    </div>
  );
};
