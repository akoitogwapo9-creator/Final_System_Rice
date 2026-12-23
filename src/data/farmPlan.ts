import type { FarmParcel, SeasonalProductionRecord } from '../types';
import type { Day } from './outlook';
import { RICE_VARIETIES, calculateCropGrowthStage, harvestInfo } from './riceVarieties.ts';
import { forecastVarieties, isEligibleHarvest } from './seedAnalytics.ts';

export type HarvestRow = {
  farmer: string;
  barangay: string;
  ecosystem: string;
  record: SeasonalProductionRecord;
};

export interface SeedPick {
  name: string;
  expected: number;
  growers: number;
  evidence: 'Tested estimate' | 'Moderate' | 'Early';
  reasons: string[];
}

const DAMAGED = 'Crop Failure / Damaged';
const MIN_GROWERS = 2;
const MAX_YIELD = 20; // MT/ha. Higher values are entry errors.
const DAY = 86400000;

const note = (record: SeasonalProductionRecord, label: string) => {
  const value = Number(record.fieldNotes?.[label]);
  return Number.isFinite(value) && value > 0 ? value : 0;
};
const yieldOf = (record: SeasonalProductionRecord) =>
  Number(record.actualProductionVolumeMt) / Number(record.harvestedAreaHa);
const varietyOf = (record: SeasonalProductionRecord) =>
  (record.seedVariety || record.varietyPlanted || '').trim().replace(/\s+/g, ' ');
const isKnown = (name: string) => Boolean(name) && !/^(unknown|n\/a|not |[-—])/i.test(name);
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const ecosystemKey = (value = '') => /upland/i.test(value) ? 'upland' : /rainfed/i.test(value) ? 'rainfed' :
  /irrigat|nia|communal/i.test(value) ? 'irrigated' : value.trim().toLowerCase();

function rankScope(rows: HarvestRow[]) {
  const groups = new Map<string, { name: string; growers: Map<string, number[]>; damaged: number; lots: number }>();
  for (const { farmer, record } of rows) {
    const name = varietyOf(record);
    const harvested = isEligibleHarvest(record) && record.actualProductionVolumeMt > 0 && yieldOf(record) <= MAX_YIELD;
    if (!farmer || !isKnown(name) || !(harvested || record.productionStatus === DAMAGED)) continue;
    const key = name.toUpperCase();
    const group = groups.get(key) || { name, growers: new Map<string, number[]>(), damaged: 0, lots: 0 };
    group.lots++;
    if (harvested) group.growers.set(farmer, [...(group.growers.get(farmer) || []), yieldOf(record)]);
    else group.damaged++;
    groups.set(key, group);
  }
  const usable = [...groups.entries()].filter(([, group]) => group.growers.size >= MIN_GROWERS);
  if (usable.length < 2) return [];

  const growerYields = usable.map(([, group]) => [...group.growers.values()].map(mean));
  const average = mean(growerYields.flat());
  const tested = new Set(forecastVarieties(rows.filter(({ record }) => yieldOf(record) <= MAX_YIELD)).map((item) => item.name));
  return usable.map(([key, group], index): SeedPick => {
    const yields = growerYields[index];
    // Small samples are pulled toward the area average. Recorded losses lower the expected result.
    const estimate = (yields.length * mean(yields) + 2 * average) / (yields.length + 2);
    const expected = estimate * (1 - group.damaged / group.lots);
    const catalog = RICE_VARIETIES.find((item) => item.name.toUpperCase() === key);
    const gap = mean(yields) - average;
    return {
      name: group.name,
      expected,
      growers: yields.length,
      evidence: tested.has(key) ? 'Tested estimate' : yields.length >= 5 ? 'Moderate' : 'Early',
      reasons: [
        `${yields.length} growers averaged ${mean(yields).toFixed(2)} MT/ha, ${Math.abs(gap).toFixed(2)} ${gap >= 0 ? 'above' : 'below'} the ${average.toFixed(2)} average here`,
        group.damaged ? `${group.damaged} of ${group.lots} recorded crops were damaged` : `No recorded damage in ${group.lots} crops`,
        ...(catalog ? [`Matures in about ${catalog.maturityDays} days`] : [])
      ]
    };
  }).sort((a, b) => b.expected - a.expected || b.growers - a.growers);
}

/** Uses the closest evidence available: the barangay and ecosystem, then the ecosystem, then all of Silago. */
export function seedRecommendations(rows: HarvestRow[], place: { barangay?: string; ecosystem?: string }) {
  const ecosystem = ecosystemKey(place.ecosystem);
  const sameEcosystem = (row: HarvestRow) => ecosystemKey(row.ecosystem) === ecosystem;
  const scopes: { label: string; rows: HarvestRow[] }[] = [];
  if (place.barangay) scopes.push({
    label: `Barangay ${place.barangay}${ecosystem ? ', same ecosystem' : ''}`,
    rows: rows.filter((row) => row.barangay === place.barangay && (!ecosystem || sameEcosystem(row)))
  });
  if (ecosystem) scopes.push({ label: 'All Silago, same ecosystem', rows: rows.filter(sameEcosystem) });
  scopes.push({ label: 'All Silago records', rows });
  for (const scope of scopes) {
    const items = rankScope(scope.rows);
    if (items.length) return { scope: scope.label, items };
  }
  return { scope: '', items: [] as SeedPick[] };
}

const recordDate = (record: SeasonalProductionRecord) =>
  record.actualHarvestDate || record.harvestDate || record.plantingDate || record.recordedAt || '';

/** Compares the last two finished crops. The factors are recorded differences, not proven causes. */
export function seasonComparison(records: SeasonalProductionRecord[] = []) {
  const finished = records.filter((record) => Number(record.harvestedAreaHa) > 0 &&
    (isEligibleHarvest(record) || record.productionStatus === DAMAGED))
    .sort((a, b) => recordDate(b).localeCompare(recordDate(a)));
  const [latest, previous] = finished;
  if (!previous) return null;
  const after = yieldOf(latest);
  const before = yieldOf(previous);
  const factors: string[] = [];
  if (varietyOf(latest).toLowerCase() !== varietyOf(previous).toLowerCase())
    factors.push(`Variety changed from ${varietyOf(previous) || 'unrecorded'} to ${varietyOf(latest) || 'unrecorded'}`);
  const [fertilizerBefore, fertilizerAfter] = [previous, latest].map((record) =>
    note(record, 'Fertilizer (kg)') / Number(record.harvestedAreaHa));
  if (fertilizerBefore && fertilizerAfter && Math.round(fertilizerBefore) !== Math.round(fertilizerAfter))
    factors.push(`Fertilizer went from ${Math.round(fertilizerBefore)} to ${Math.round(fertilizerAfter)} kg/ha`);
  if (previous.plantingDate && latest.plantingDate && previous.plantingDate.slice(5, 7) !== latest.plantingDate.slice(5, 7))
    factors.push(`Planted in a different month (${previous.plantingDate.slice(0, 7)}, then ${latest.plantingDate.slice(0, 7)})`);
  const kuhol = note(latest, 'Golden kuhol damage (%)');
  if (kuhol) factors.push(`Golden kuhol damage recorded at ${kuhol}%`);
  if (latest.productionStatus === DAMAGED) factors.push('The latest crop was recorded as damaged');
  const explanation = latest.fieldNotes?.['Damage or yield explanation']?.trim();
  if (explanation) factors.push(`LFT note: ${explanation}`);
  return {
    before, after, factors, latest, previous,
    change: before > 0 ? Math.round(((after - before) / before) * 100) : null
  };
}

export interface Advice { level: 'warning' | 'info'; text: string }

const manilaDay = (date: Date) => new Date(date.getTime() + 8 * 3600000).toISOString().slice(0, 10);
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);

/** Stage, input and weather guidance from the recorded crop. Rates stay with the LFT and soil test. */
export function farmAdvice(parcel: FarmParcel, now = new Date(), weather: Day[] = []): Advice[] {
  const advice: Advice[] = [];
  const warn = (text: string) => advice.push({ level: 'warning', text });
  const info = (text: string) => advice.push({ level: 'info', text });
  const records = parcel.seasonalRecords || [];
  const current = records.find((record) => record.plantingDate && record.plantingDate === parcel.plantingDate);
  const variety = varietyOf(current || {} as SeasonalProductionRecord) || parcel.variety || parcel.breed;
  const growth = calculateCropGrowthStage(parcel.plantingDate, variety, now);

  if (growth.stage === 'N/A') return [{ level: 'info', text: 'Record the planting date and variety to get a crop plan.' }];
  if (current && current.productionStatus !== 'Standing Crop' && current.productionStatus !== 'Not recorded') {
    info('This crop is finished. Record the next planting to start a new plan.');
  } else if (/harvested|harvest completed|damaged|crop failure/i.test(`${parcel.standingCropStage || ''} ${parcel.healthStatus || ''}`)) {
    info('This crop is marked finished. Record the next planting to start a new plan.');
  } else {
    const today = manilaDay(now);
    const left = daysBetween(today, growth.estimatedHarvestDate);
    if (growth.stage === 'Scheduled') info(`Planting is scheduled for ${parcel.plantingDate}. Prepare the seed, land and basal fertilizer.`);
    else if (left < 0) warn(`${-left} days past the estimated harvest on ${growth.estimatedHarvestDate}. Check the field and record the result.`);
    else if (left <= 14) info(`Harvest expected in ${left} days, on ${growth.estimatedHarvestDate}. Drain the field and arrange drying.`);

    if (growth.stage !== 'Scheduled' && growth.dap <= 30)
      warn('Young plants are most at risk from golden kuhol. Keep water shallow and collect snails and eggs.');
    if (growth.stage === 'Newly Planted') info('Basal fertilizer window. Confirm the product and rate with the LFT.');
    else if (growth.stage === 'Vegetative Stage')
      info(growth.dap >= growth.vegetativeNet - 7
        ? 'Panicle initiation is near. Prepare the last nitrogen top-dressing and keep the field irrigated.'
        : 'Active tillering. This is the main window for nitrogen top-dressing and weeding.');
    else if (growth.stage === 'Reproductive Stage') info('Flowering stage. Keep steady water and avoid late nitrogen.');
    else if (growth.stage === 'Ripening / Maturity Stage') info('Grain is ripening. Stop fertilizer and drain one to two weeks before harvest.');

    const atHarvest = left <= 14 && weather.filter((day) => day.rain >= 20);
    if (atHarvest && atHarvest.length) warn(`Heavy rain is forecast on ${atHarvest.map((day) => day.date).join(', ')}, close to harvest. Consider an earlier harvest day.`);
    else if (weather.some((day) => day.rain >= 20)) warn('Heavy rain is forecast this week. Clear the drainage and delay fertilizer.');
    if (weather.some((day) => day.heat >= 35)) warn('High heat is forecast. Keep water in the field, especially at flowering.');
    if (weather.some((day) => day.wind >= 35)) warn('Strong wind is forecast. Check the crop for lodging.');

    if (growth.dap > 21 && !(current && note(current, 'Fertilizer (kg)'))) info('No fertilizer is recorded for this crop yet.');
    if (growth.dap > 7 && !(current && (note(current, 'Seedlings (count)') || note(current, 'Seed used (kg)')))) info('No seedlings or seed quantity is recorded for this crop yet.');
  }
  const lastDamage = records.filter((record) => record !== current && record.productionStatus === DAMAGED)
    .sort((a, b) => recordDate(b).localeCompare(recordDate(a)))[0];
  if (lastDamage) warn(`This farm had a damaged crop in ${lastDamage.seasonName || lastDamage.season || 'an earlier season'}${lastDamage.fieldNotes?.['Damage or yield explanation'] ? `: ${lastDamage.fieldNotes['Damage or yield explanation']}` : ''}.`);
  return advice.sort((a, b) => Number(b.level === 'warning') - Number(a.level === 'warning'));
}

export function harvestBoard(parcels: FarmParcel[], now = new Date()) {
  const today = manilaDay(now);
  const order = { Overdue: 0, Due: 1, Ripening: 2 };
  return parcels.filter((parcel) => !parcel.isArchived).flatMap((parcel) => {
    const harvest = harvestInfo(parcel, now);
    if (!harvest?.estimatedDate) return [];
    const left = daysBetween(today, harvest.estimatedDate);
    const status: keyof typeof order = left < 0 ? 'Overdue' : left <= 14 || harvest.ready ? 'Due' : 'Ripening';
    return [{ parcel, status, daysLeft: left, date: harvest.estimatedDate }];
  }).sort((a, b) => order[a.status] - order[b.status] || a.daysLeft - b.daysLeft);
}

export function latestUpdates(parcels: FarmParcel[], limit = 8) {
  return parcels.flatMap((parcel) => (parcel.seasonalRecords || []).map((record) => ({
    parcel, record, time: Date.parse(record.recordedAt || '')
  }))).filter((update) => Number.isFinite(update.time)).sort((a, b) => b.time - a.time).slice(0, limit);
}

export function inputTotals(records: SeasonalProductionRecord[]) {
  const total = { seedlings: 0, seedKg: 0, fertilizerKg: 0, logged: 0 };
  for (const record of records) {
    const values = [note(record, 'Seedlings (count)'), note(record, 'Seed used (kg)'), note(record, 'Fertilizer (kg)')];
    total.seedlings += values[0];
    total.seedKg += values[1];
    total.fertilizerKg += values[2];
    if (values.some(Boolean)) total.logged++;
  }
  return total;
}
