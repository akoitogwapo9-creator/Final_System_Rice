import type { FarmParcel } from '../types';
import { cropStage, currentStep, fertilizerPlan, inStock, PESTS, seedAdvice, STAGES, WEATHERS, weatherNow } from './cropGuide.ts';
import type { Pest, Stage } from './cropGuide.ts';
import type { Day } from './outlook';
import { calculateCropGrowthStage } from './riceVarieties.ts';
import { getSeasonIdentity } from './seasonalProduction.ts';
import { areaOf, areaProblem, compareVarieties, cropIn, estimateYield, fertilizerGroup, harvestFrom, varietyKey, waterOf } from './yieldForecast.ts';
import type { Estimate, History, Kind, Water } from './yieldForecast.ts';

export const NOT_ENOUGH = 'Insufficient historical data for a reliable harvest prediction.';
export const REFERENCES = {
  seed: ['PhilRice, recommended varieties for the season', 'https://www.philrice.gov.ph/'],
  fertilizer: ['PhilRice, PalayCheck System 2022, Key Check 5', 'https://www.philrice.gov.ph/wp-content/uploads/2023/02/PalayCheck-System-2022-Revised-Edition.pdf'],
  pest: ['Fertilizer and Pesticide Authority, Registered Products', 'https://fpa.da.gov.ph/']
} as const;
/** Extra field notes written in the harvest log. */
export const SOIL_NOTE = 'Soil test result';
export const PEST_NOTE = 'Pest or disease seen';
export const SEVERITY_NOTE = 'Pest severity';
export const SPRAY_NOTE = 'Pesticide used';

export interface PestReport { name: string; barangay: string; tag: string; date: string; severity: string; checked: boolean }
type Check = { kind: string; parcel_id: string | null; barangay: string; result: string; checked_at: string; status?: string };

/** Pest checks and harvest log notes from the last 12 months. Reports ruled out in the field are left out. */
export function pestReports(parcels: FarmParcel[], checks: Check[], now = new Date()): PestReport[] {
  const since = new Date(now.getTime() - 365 * 86400000).toISOString().slice(0, 10);
  const named = (text: string) => PESTS.filter((pest) => text.toLowerCase().includes(pest.name[0].toLowerCase())).map((pest) => pest.name[0]);
  return [
    ...checks.filter((check) => check.kind === 'Pest' && check.status !== 'Ruled out').flatMap((check) => named(check.result).map((name) => ({ name, barangay: check.barangay, tag: check.parcel_id || '', date: check.checked_at.slice(0, 10), severity: '', checked: check.status === 'Confirmed' }))),
    ...parcels.filter((parcel) => !parcel.isArchived).flatMap((parcel) => (parcel.seasonalRecords || []).flatMap((record) => {
      const note = record.fieldNotes?.[PEST_NOTE]?.trim() || '', kuhol = Number(record.fieldNotes?.['Golden kuhol damage (%)']) || 0;
      const names = note ? named(note).length ? named(note) : [note] : [];
      if (kuhol > 0 && !names.includes('Golden kuhol')) names.push('Golden kuhol');
      return names.map((name) => ({ name, barangay: parcel.barangay, tag: parcel.tagNumber, date: (record.recordedAt || record.plantingDate || '').slice(0, 10), severity: record.fieldNotes?.[SEVERITY_NOTE] || (name === 'Golden kuhol' && kuhol ? `${kuhol}% damage` : ''), checked: true }));
    }))
  ].filter((report) => report.date >= since).sort((a, b) => b.date.localeCompare(a.date));
}

export interface SeedPlan { name: string; type: string; basis: 'Silago harvests' | 'PhilRice guide' | 'None'; reason: string; caution: string; registered: string }
export function seedPlan(history: History, target: { kind: Kind; water: Water; land: string; planting: Date }): SeedPlan & { compared: ReturnType<typeof compareVarieties> } {
  const compared = compareVarieties(history, target), pick = compared.pick;
  const guide = target.water === 'irrigated' || target.water === 'rainfed' ? seedAdvice(weatherNow(target.planting), target.water) : [];
  if (pick) {
    const others = compared.rows.filter((row) => row.usable).length - 1, listed = guide.find((seed) => varietyKey(seed.name) === pick.key);
    return { compared, name: pick.name, type: pick.type || 'Type not recorded', basis: 'Silago harvests',
      reason: `Best result among ${others + 1} varieties with enough records (${compared.scope}). ${pick.harvests} completed harvests from ${pick.growers} growers averaged ${pick.yield.toFixed(2)} MT/ha, and ${pick.losses} of ${pick.harvests + pick.losses} crops were damaged.${listed ? ' It is also in the PhilRice guide for this field.' : ''}`,
      caution: listed?.caution?.[0] || '', registered: pick.key.startsWith('RC ') ? 'Has an NSIC or PSB number' : 'No NSIC or PSB number on file. The officer checks its registration.' };
  }
  const seed = guide[0];
  if (!seed) return { compared, name: '', type: '', basis: 'None', reason: target.water === 'upland' ? 'The guide has no upland varieties, and there are not enough upland harvest records to compare.' : 'The field type is not recorded, so no variety can be matched.', caution: '', registered: '' };
  return { compared, name: seed.name, type: seed.name === 'Hybrid' ? 'Hybrid' : 'Inbred', basis: 'PhilRice guide', caution: seed.caution?.[0] || '', registered: 'Has an NSIC or PSB number',
    reason: `${seed.why[0]}. Silago does not have enough harvests of two or more varieties under these conditions to compare them yet, so this follows the general guide.` };
}

export interface FertilizerPlan { product: string; quantity: string; schedule: string[]; conditions: string; reason: string; benefit: string; given: string }
export function fertilizerFor({ water, hybrid, stage, planting, area, soil, given, days }: { water: Water; hybrid: boolean; stage: Stage; planting: Date; area: number; soil: string; given: string; days: Day[] }): FertilizerPlan {
  const weather = weatherNow(planting), steps = fertilizerPlan(weather, area), next = steps.find((step) => step.id === currentStep(stage));
  // The guide's amounts were written for irrigated inbred rice only.
  const supported = water === 'irrigated' && !hybrid && !soil && area > 0;
  const rain = days.slice(0, 4).some((day) => day.rain >= 20);
  return {
    product: stage === 'ripening' ? 'None now. The grain is ripening' : next?.what || steps.find((step) => ['basal', 'tillering', 'panicle', 'heading'].indexOf(step.id) > ['basal', 'tillering', 'panicle', 'heading'].indexOf(currentStep(stage)))?.what || 'None at this stage',
    quantity: stage === 'ripening' ? '' : soil ? 'Follow the soil test on file' : supported && next ? `${next.kg} kg, about ${next.bags} bags of 50 kg, for ${area.toFixed(2)} ha` : supported ? '' : 'No amount given. It needs a soil test or the officer, because the general rate is only for irrigated inbred rice',
    schedule: steps.map((step) => `${step.when[0]}: ${step.what}${supported ? `, ${step.kg} kg` : ''}`),
    conditions: rain ? 'Wait. Heavy rain in the next 4 days would wash it away.' : days.length ? 'No heavy rain in the next 4 days. Apply to a field with shallow water.' : 'The forecast could not be loaded. Check the weather before applying.',
    reason: soil ? `Soil test on file: ${soil}` : `General guide for ${WEATHERS.find(([id]) => id === weather)![1][0].toLowerCase()} and the crop stage. No soil test is on file for this farm.`,
    benefit: '14-14-14 supplies nitrogen, phosphorus and potassium for early growth. Urea adds nitrogen while leaves and panicles form. Decomposed straw or organic fertilizer helps keep the soil healthy alongside them.',
    given: given || 'None recorded this season'
  };
}

export interface PestPlan { name: string; severity: string; prevent: string; now: string; confirmed: boolean; pest?: Pest }
export const pestPlan = (reports: PestReport[]): PestPlan[] => [...new Set(reports.map((report) => report.name))].slice(0, 3).map((name) => {
  const pest = PESTS.find((item) => item.name[0] === name), own = reports.filter((report) => report.name === name);
  return { name, pest, severity: own.find((report) => report.severity)?.severity || 'Not recorded', confirmed: own.some((report) => report.checked), prevent: pest?.prevent[0] || 'Ask the officer to identify it first.', now: pest?.now[0] || 'Ask the officer to identify it before any treatment.' };
});
export const sprayWeather = (days: Day[]) => !days.length ? 'The forecast could not be loaded. Check the weather first.' : days.slice(0, 2).some((day) => day.rain >= 5) ? 'Not suitable today or tomorrow. Rain is forecast and would wash the spray off.' : 'No significant rain today or tomorrow. Spray only when there is no wind.';

export interface FarmAnalysis {
  parcel: FarmParcel; season: string; kind: Kind; water: Water; land: string; area: number; stage: string; planted: boolean; finished: string; variety: string;
  estimate: Estimate | null; harvestDate: string; seed: ReturnType<typeof seedPlan>; fertilizer: FertilizerPlan; pests: PestPlan[]; nearby: PestReport[]; spray: string; sprayed: string;
  own: { harvests: number; yield: number; losses: number }; risks: string[]; missing: string[];
}
export function analyseFarm({ parcel, season, history, reports, days, land, now = new Date() }: { parcel: FarmParcel; season: string; history: History; reports: PestReport[]; days: Day[]; land: string; now?: Date }): FarmAnalysis {
  const kind = (getSeasonIdentity(season)?.kind || 'Dry') as Kind, crop = cropIn(parcel, season), area = areaOf(parcel);
  const finished = crop && crop.status !== 'Standing Crop' && crop.status !== 'Not recorded' ? crop.status : '';
  const water = waterOf(crop?.record?.ecosystem || parcel.ecosystem || parcel.purpose), notes = crop?.record?.fieldNotes || {};
  const growth = calculateCropGrowthStage(finished ? '' : crop?.plantingDate, crop?.record?.seedVariety || parcel.variety || parcel.breed, now), stage = cropStage(growth);
  const planting = crop?.plantingDate && !finished ? new Date(crop.plantingDate) : now;
  const seed = seedPlan(history, { kind, water, land, planting }), variety = crop?.variety || (seed.basis === 'Silago harvests' ? varietyKey(seed.name) : '');
  const soil = [notes[SOIL_NOTE], ...(parcel.seasonalRecords || []).map((record) => record.fieldNotes?.[SOIL_NOTE])].find((value) => value?.trim()) || '';
  const mine = reports.filter((report) => report.tag === parcel.tagNumber), nearby = reports.filter((report) => report.barangay === parcel.barangay && report.tag !== parcel.tagNumber);
  const area_ = areaProblem(parcel), order = getSeasonIdentity(season) ? getSeasonIdentity(season)!.year * 2 + Number(kind === 'Wet') : 0;
  const estimate = area_ ? null : estimateYield(history, { kind, variety, water, barangay: parcel.barangay, skip: `${parcel.tagNumber}/${order}` });
  const own = history.harvests.filter((row) => row.tag === parcel.tagNumber && row.kind === kind), lost = history.losses.filter((row) => row.tag === parcel.tagNumber);
  const volume = own.reduce((sum, row) => sum + row.volume, 0), ownArea = own.reduce((sum, row) => sum + row.area, 0);
  const pests = pestPlan(mine);
  const risks = [
    ...pests.map((pest) => `${pest.name} was reported on this farm`),
    ...(nearby.length ? [`${[...new Set(nearby.map((report) => report.name))].slice(0, 3).join(', ')} reported elsewhere in Barangay ${parcel.barangay}`] : []),
    ...(lost.length ? [`This farm lost ${lost.length} ${lost.length === 1 ? 'crop' : 'crops'} before`] : []),
    ...(estimate?.losses ? [`${estimate.losses} of ${estimate.losses + estimate.harvests} similar crops were damaged`] : []),
    ...(water === 'rainfed' ? ['The field depends on rain'] : []),
    ...(days.some((day) => day.rain >= 20) ? ['Heavy rain is forecast this week'] : []), ...(days.some((day) => day.heat >= 35) ? ['High heat is forecast this week'] : []), ...(days.some((day) => day.wind >= 35) ? ['Strong wind is forecast this week'] : [])
  ];
  const missing = [
    ...(area_ ? [area_] : []), ...(!crop ? ['No planting is recorded for this season'] : !crop.variety ? ['The variety is not recorded'] : []), ...(crop && !crop.plantingDate ? ['The planting date is missing, so the crop stage and harvest date are unknown'] : []),
    ...(!water ? ['The water supply is not recorded'] : []), ...(!soil ? ['No soil test is on file'] : []), ...(crop && !fertilizerGroup(notes['Fertilizer product']) ? ['No fertilizer is recorded this season'] : []),
    ...(parcel.parcelVerificationStatus !== 'Verified by MAO' ? ['The farm is not yet verified by the office'] : []), ...(!days.length ? ['The weather forecast could not be loaded'] : [])
  ];
  return { parcel, season, kind, water, land, area, planted: !!crop, finished, variety, estimate, seed, pests, nearby, risks, missing, stage: crop && !finished ? STAGES.find(([id]) => id === stage)![1][0] : finished || 'Not planted yet',
    harvestDate: crop?.plantingDate && !finished ? growth.estimatedHarvestDate : '', spray: sprayWeather(days), sprayed: notes[SPRAY_NOTE]?.trim() || 'None recorded this season',
    fertilizer: fertilizerFor({ water, hybrid: crop?.record?.seedType ? crop.record.seedType === 'HYBRID' : seed.type === 'Hybrid', stage, planting, area, soil, days, given: notes['Fertilizer product'] ? `${notes['Fertilizer product']}${notes['Fertilizer (kg)'] ? `, ${notes['Fertilizer (kg)']} kg` : ''}` : '' }),
    own: { harvests: own.length, yield: ownArea ? volume / ownArea : 0, losses: lost.length } };
}

/** What the prediction cannot tell. Saved with every analysis. */
export function limitsOf(analysis: FarmAnalysis) {
  const { estimate } = analysis;
  return [...(estimate ? [`Based on ${estimate.scope}`, ...(!estimate.sameVariety ? ['The records cover all varieties, not this one alone'] : []), 'Soil, fertilizer, pests and weather are listed as risks but do not change the number'] : [NOT_ENOUGH]), ...analysis.missing];
}
export const stockFor = (name: string, items: { item: string; category: string }[], category: 'Seed' | 'Fertilizer') => category === 'Seed' ? !!name && inStock(name, items.filter((item) => item.category === category).map((item) => item.item)) :
  items.some((item) => item.category === category && !!fertilizerGroup(name) && fertilizerGroup(item.item) === fertilizerGroup(name));
export const sacksOf = (mt: number, sackKg: number) => Math.round(harvestFrom(1, mt, sackKg).sacks);
