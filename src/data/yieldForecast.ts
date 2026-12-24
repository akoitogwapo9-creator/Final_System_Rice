import type { FarmParcel, SeasonalProductionRecord } from '../types';
import { farmerKey } from './officeRegistry.ts';
import { RICE_VARIETIES } from './riceVarieties.ts';
import { getSeasonIdentity, getSeasonRecord, matchesSeasonFilter } from './seasonalProduction.ts';

/*
 * Harvest estimates from completed harvests only.
 *   Yield (MT/ha)         = total harvest volume / total harvested area
 *   Estimated harvest     = farm area x yield
 *   Kilograms and sacks   = MT x 1,000, then divided by the sack weight set by the office
 * Wet and dry seasons are never mixed, and nothing is estimated below the minimum number of records.
 */
export const MIN_HARVESTS = 5;
export const MIN_GROWERS = 3;
export const LARGE_FARM_HA = 10; // Larger farms are checked by the office before they count.
const MAX_YIELD = 12; // MT/ha. Above the best potential yield of any variety in the registry, so likely a unit error.
const DAY = 86400000;

export type Kind = 'Wet' | 'Dry';
export type Water = 'irrigated' | 'rainfed' | 'upland' | '';
export type LandOf = (parcel: FarmParcel) => string;

export interface Harvest {
  tag: string; farmer: string; barangay: string; variety: string; name: string; type: 'Hybrid' | 'Inbred' | '';
  kind: Kind; year: number; order: number; water: Water; land: string; area: number; volume: number; yield: number; product: string;
}
export type Loss = Omit<Harvest, 'area' | 'volume' | 'yield'>;
export interface Problem { parcel: FarmParcel; season: string; reason: string }
export interface History { harvests: Harvest[]; losses: Loss[]; problems: Problem[]; standing: number }

export const areaOf = (parcel: FarmParcel) => Number(parcel.areaHa || parcel.weightKg || 0);
export const waterOf = (value = ''): Water => /upland/i.test(value) ? 'upland' : /rainfed/i.test(value) ? 'rainfed' : /irrigat|\bnia\b|communal/i.test(value) ? 'irrigated' : '';

/** "222", "RC222" and "NSIC Rc 222 (Tubigan 18)" are one variety. */
export function varietyKey(value = '') {
  const name = value.trim().replace(/\s+/g, ' ');
  if (!name || /^(unknown|n\/a|none|not |[-—])/i.test(name)) return '';
  const code = name.match(/(?:\brc\s*|^nsic\s*|^)(\d{2,3})\s*(h)?(?![\d-])/i);
  return code ? `RC ${code[1]}${code[2] ? 'H' : ''}` : name.toUpperCase();
}
export const varietyName = (key: string) => key.startsWith('RC ') ? `Rc ${key.slice(3)}` : key;

const typeOf = (record: Pick<SeasonalProductionRecord, 'seedType'>, key: string): Harvest['type'] => {
  const type = record.seedType || RICE_VARIETIES.find((item) => varietyKey(item.name) === key)?.seedType;
  return type === 'HYBRID' ? 'Hybrid' : type === 'INBRED' ? 'Inbred' : '';
};

export function fertilizerGroup(value = '') {
  const found = [/14\s*-\s*14\s*-\s*14|complete/i.test(value) && 'Complete (14-14-14)', /46\s*-\s*0\s*-\s*0|urea/i.test(value) && 'Urea (46-0-0)', /organic|compost|manure|vermi/i.test(value) && 'Organic'].filter(Boolean);
  return found.join(' and ') || (/^(none|n\/a|no|wala)?$/i.test(value.trim()) ? '' : value.trim());
}

const calendar = (value?: string) => value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.parse(value) : NaN;

/** Sorts every season record into usable harvests, damaged crops, standing crops and records to correct. */
export function readHistory(parcels: FarmParcel[], landOf: LandOf, now = new Date()): History {
  const history: History = { harvests: [], losses: [], problems: [], standing: 0 };
  const seen = new Set<string>();
  for (const parcel of parcels) {
    if (parcel.isArchived) continue;
    for (const record of parcel.seasonalRecords || []) {
      const damaged = record.productionStatus === 'Crop Failure / Damaged';
      if (!damaged && record.productionStatus !== 'Harvest Completed') { if (record.productionStatus === 'Standing Crop') history.standing++; continue; }
      const problem = (reason: string) => { history.problems.push({ parcel, season: record.season, reason }); };
      const season = getSeasonIdentity(record.season);
      if (!season) { problem('No cropping season'); continue; }
      const farmer = farmerKey(parcel);
      const order = season.year * 2 + Number(season.kind === 'Wet');
      const key = varietyKey(record.seedVariety || record.varietyPlanted);
      const area = Number(record.harvestedAreaHa), volume = Number(record.actualProductionVolumeMt);
      const place = `${parcel.tagNumber}/${order}`;
      // The same harvest is sometimes saved under two lots of one farmer.
      const copy = !damaged && record.actualHarvestDate ? `${farmer}/${order}/${record.actualHarvestDate}/${area}/${volume}/${key}` : place;
      if (seen.has(place) || seen.has(copy)) { problem('Saved twice'); continue; }
      const base: Loss = { tag: parcel.tagNumber, farmer, barangay: parcel.barangay, variety: key, name: varietyName(key), type: typeOf(record, key), kind: season.kind as Kind, year: season.year, order,
        water: waterOf(record.ecosystem || parcel.ecosystem || parcel.purpose), land: landOf(parcel), product: fertilizerGroup(record.fieldNotes?.['Fertilizer product']) };
      const planted = calendar(record.plantingDate), harvested = calendar(record.actualHarvestDate);
      if (damaged) { seen.add(place); history.losses.push(base); continue; }
      const farm = areaOf(parcel), bags = Number(record.actualProductionBags || 0);
      const reason = !(area > 0) ? 'No harvested area' : !(volume > 0) ? 'No harvest volume' :
        area > LARGE_FARM_HA ? 'Unusually large harvested area' : farm > 0 && area > farm * 1.1 + 0.01 ? 'Harvested area is larger than the farm' :
        volume / area > MAX_YIELD ? 'Yield is too high. Check if the volume is in metric tons' : volume / area < 0.1 ? 'Yield is almost zero. Check the unit' :
        bags > 0 && Math.abs(bags / 20 - volume) > Math.max(0.1, volume * 0.1) ? 'Sacks and metric tons do not agree' :
        harvested > now.getTime() + DAY ? 'Harvest date is in the future' : harvested < planted ? 'Harvested before it was planted' :
        harvested - planted < 60 * DAY || harvested - planted > 240 * DAY ? 'Days from planting to harvest are not possible' : '';
      if (reason) { problem(reason); continue; }
      seen.add(place); seen.add(copy);
      history.harvests.push({ ...base, area, volume, yield: volume / area });
    }
  }
  return history;
}

const growersOf = (rows: { farmer: string }[]) => new Set(rows.map((row) => row.farmer)).size;
const enough = (rows: Harvest[]) => rows.length >= MIN_HARVESTS && growersOf(rows) >= MIN_GROWERS;
function quantile(sorted: number[], part: number) {
  const at = (sorted.length - 1) * part, low = Math.floor(at);
  return sorted[low] + (sorted[Math.ceil(at)] - sorted[low]) * (at - low);
}

export interface Totals { harvests: number; growers: number; farms: number; volume: number; area: number; yield: number; low: number; high: number; losses: number; lossRate: number }
/** Low and high are the lower and upper quarter of the recorded yields. */
export function totals(rows: Harvest[], losses: Loss[] = []): Totals {
  const volume = rows.reduce((sum, row) => sum + row.volume, 0), area = rows.reduce((sum, row) => sum + row.area, 0);
  const sorted = rows.map((row) => row.yield).sort((a, b) => a - b), typical = area ? volume / area : 0;
  return { harvests: rows.length, growers: growersOf(rows), farms: new Set(rows.map((row) => row.tag)).size, volume, area, yield: typical,
    low: rows.length ? Math.min(typical, quantile(sorted, 0.25)) : 0, high: rows.length ? Math.max(typical, quantile(sorted, 0.75)) : 0,
    losses: losses.length, lossRate: rows.length + losses.length ? losses.length / (rows.length + losses.length) : 0 };
}

export interface Target { kind: Kind; variety: string; water: Water; barangay: string; product?: string; before?: number; skip?: string }
export interface Estimate extends Totals { scope: string; sameVariety: boolean; level: 'Strong' | 'Moderate' | 'Limited' }

/** Uses the closest group of past harvests that is large enough. Returns null when there is none. */
export function estimateYield({ harvests, losses }: Pick<History, 'harvests' | 'losses'>, target: Target): Estimate | null {
  const fits = (row: Loss) => row.kind === target.kind && (target.before === undefined || row.order < target.before) && `${row.tag}/${row.order}` !== target.skip && (!target.product || row.product === target.product);
  const water = (row: Loss) => row.water === target.water, variety = (row: Loss) => row.variety === target.variety;
  const season = `${target.kind.toLowerCase()} season`;
  const scopes: [string, boolean, (row: Loss) => boolean][] = [];
  if (target.variety && target.water) scopes.push(
    [`${varietyName(target.variety)}, ${target.water}, ${season}, Barangay ${target.barangay}`, true, (row) => variety(row) && water(row) && row.barangay === target.barangay],
    [`${varietyName(target.variety)}, ${target.water}, ${season}, all Silago`, true, (row) => variety(row) && water(row)]);
  // Upland rice yields too differently from paddy rice to borrow from it.
  if (target.variety && target.water !== 'upland') scopes.push([`${varietyName(target.variety)}, ${season}, any lowland field`, true, (row) => variety(row) && row.water !== 'upland']);
  if (target.water) scopes.push([`any variety, ${target.water}, ${season}, all Silago`, false, water]);
  for (const [scope, sameVariety, test] of scopes) {
    const rows = harvests.filter((row) => fits(row) && test(row));
    if (!enough(rows)) continue;
    const sum = totals(rows, losses.filter((row) => fits(row) && test(row)));
    return { ...sum, scope, sameVariety, level: sameVariety && sum.harvests >= 30 && sum.growers >= 15 ? 'Strong' : sum.harvests >= 10 && sum.growers >= 5 ? 'Moderate' : 'Limited' };
  }
  return null;
}

export const harvestFrom = (areaHa: number, yieldMtHa: number, sackKg: number) => {
  const mt = areaHa * yieldMtHa;
  return { mt, kg: mt * 1000, sacks: mt * 1000 / sackKg };
};

export interface Tested { points: { row: Harvest; predicted: number }[]; error: number | null; percent: number | null }
/** Checks the method on the past: each harvest is estimated using only the seasons before it. */
export function testOnPast(history: Pick<History, 'harvests' | 'losses'>): Tested {
  const known = new Map<string, Estimate | null>();
  const points = history.harvests.flatMap((row) => {
    const key = [row.order, row.variety, row.water, row.barangay].join('/');
    if (!known.has(key)) known.set(key, estimateYield(history, { ...row, before: row.order, product: undefined }));
    const guess = known.get(key);
    return guess ? [{ row, predicted: guess.yield }] : [];
  });
  const mean = (read: (point: typeof points[number]) => number) => points.length ? points.reduce((sum, point) => sum + read(point), 0) / points.length : null;
  return { points, error: mean(({ row, predicted }) => Math.abs(row.yield - predicted)), percent: mean(({ row, predicted }) => Math.abs(row.yield - predicted) / row.yield * 100) };
}

export interface VarietyRow extends Totals { key: string; name: string; type: Harvest['type']; usable: boolean; score: number }
/** Compares varieties under the same season and water supply. Small groups are pulled to the average and losses lower the score, so popularity alone never wins. */
export function compareVarieties({ harvests, losses }: Pick<History, 'harvests' | 'losses'>, target: { kind: Kind; water: Water; land?: string }) {
  const same = (row: Loss) => row.kind === target.kind && !!row.variety && (!target.water || row.water === target.water);
  const read = (test: (row: Loss) => boolean) => {
    const pool = harvests.filter(test), average = totals(pool).yield;
    return [...new Set(pool.map((row) => row.variety))].map((key): VarietyRow => {
      const rows = pool.filter((row) => row.variety === key), sum = totals(rows, losses.filter((row) => test(row) && row.variety === key));
      return { ...sum, key, name: varietyName(key), type: rows.find((row) => row.type)?.type || '', usable: enough(rows), score: (sum.growers * sum.yield + 3 * average) / (sum.growers + 3) * (1 - sum.lossRate) };
    }).sort((a, b) => Number(b.usable) - Number(a.usable) || b.score - a.score);
  };
  const label = `${target.kind.toLowerCase()} season${target.water ? `, ${target.water}` : ''}`;
  const near = target.land ? read((row) => same(row) && row.land === target.land) : [];
  const local = near.filter((row) => row.usable).length > 1;
  const rows = local ? near : read(same);
  // One variety on its own has nothing to be compared with.
  return { rows, scope: local ? `${label}, ${target.land!.toLowerCase()} barangays` : `${label}, all Silago`, pick: rows.filter((row) => row.usable).length > 1 ? rows[0] : null };
}

export type Compare = 'kind' | 'type' | 'water' | 'land' | 'variety' | 'barangay' | 'product';
export function groupHarvests({ harvests, losses }: Pick<History, 'harvests' | 'losses'>, by: Compare) {
  const read = (row: Loss) => by === 'variety' ? row.name : row[by];
  return [...new Set([...harvests, ...losses].map(read))].filter(Boolean).map((name) => ({ name, ...totals(harvests.filter((row) => read(row) === name), losses.filter((row) => read(row) === name)) }))
    .sort((a, b) => b.yield - a.yield);
}
export function bySeason({ harvests, losses }: Pick<History, 'harvests' | 'losses'>) {
  return [...new Set([...harvests, ...losses].map((row) => row.order))].sort((a, b) => a - b).map((order) => {
    const rows = harvests.filter((row) => row.order === order);
    return { order, name: `${order % 2 ? 'Wet' : 'Dry'} ${Math.floor(order / 2)}`, ...totals(rows, losses.filter((row) => row.order === order)) };
  });
}

/** This farm's crop for one season, or undefined when nothing was planted. */
export function cropIn(parcel: FarmParcel, season: string) {
  const record = getSeasonRecord(parcel, season);
  if (record) return { status: record.productionStatus, variety: varietyKey(record.seedVariety), plantingDate: record.plantingDate, record };
  return parcel.plantingDate && matchesSeasonFilter(parcel.croppingSeason || parcel.season, season) ?
    { status: 'Standing Crop' as const, variety: varietyKey(parcel.variety || parcel.breed), plantingDate: parcel.plantingDate, record: undefined } : undefined;
}

export const areaProblem = (parcel: FarmParcel) => !(areaOf(parcel) > 0) ? 'No farm area' : areaOf(parcel) > LARGE_FARM_HA ? `Unusually large area, over ${LARGE_FARM_HA} ha` : '';

export interface ForecastRow { parcel: FarmParcel; area: number; estimate: Estimate }
/** Adds up farm estimates. Every farm that is left out is listed with its reason. */
export function forecastFarms(parcels: FarmParcel[], history: History, { season, planted, unverified }: { season: string; planted: boolean; unverified: boolean }) {
  const kind = getSeasonIdentity(season)?.kind as Kind | undefined;
  const rows: ForecastRow[] = [], excluded = new Map<string, FarmParcel[]>(), points = new Set<string>(), cache = new Map<string, Estimate | null>();
  const harvested = { farms: 0, mt: 0 };
  const finished = new Map(history.harvests.map((row) => [`${row.tag}/${row.order}`, row]));
  const order = kind ? getSeasonIdentity(season)!.year * 2 + Number(kind === 'Wet') : 0;
  for (const parcel of parcels) {
    if (parcel.isArchived) continue;
    const leave = (reason: string) => { excluded.set(reason, [...(excluded.get(reason) || []), parcel]); };
    const crop = cropIn(parcel, season), point = Number(parcel.lat) && Number(parcel.lng) ? `${Number(parcel.lat).toFixed(5)}/${Number(parcel.lng).toFixed(5)}` : '';
    const area = areaProblem(parcel);
    if (crop?.status === 'Harvest Completed') { const done = finished.get(`${parcel.tagNumber}/${order}`); if (done) { harvested.farms++; harvested.mt += done.volume; leave('Already harvested this season'); } else leave('Harvest record needs checking'); continue; }
    if (crop?.status === 'Crop Failure / Damaged') { leave('Crop was damaged this season'); continue; }
    if (planted && !crop) { leave('No planting recorded for this season'); continue; }
    if (area) { leave(area); continue; }
    if (point && points.has(point)) { leave('Same GPS point as another farm'); continue; }
    if (!unverified && parcel.parcelVerificationStatus !== 'Verified by MAO') { leave('Farm not yet verified by the office'); continue; }
    const water = waterOf(crop?.record?.ecosystem || parcel.ecosystem || parcel.purpose), variety = crop?.variety || '';
    const key = [variety, water, parcel.barangay].join('/');
    if (kind && !cache.has(key)) cache.set(key, estimateYield(history, { kind, variety, water, barangay: parcel.barangay }));
    const estimate = cache.get(key);
    if (!estimate) { leave('Not enough past harvests like this farm'); continue; }
    if (point) points.add(point);
    rows.push({ parcel, area: areaOf(parcel), estimate });
  }
  const sum = (read: (row: ForecastRow) => number) => rows.reduce((value, row) => value + row.area * read(row), 0);
  return { rows, harvested, area: sum(() => 1), typical: sum((row) => row.estimate.yield), low: sum((row) => row.estimate.low), high: sum((row) => row.estimate.high),
    excluded: [...excluded].map(([reason, farms]) => ({ reason, farms })).sort((a, b) => b.farms.length - a.farms.length) };
}
