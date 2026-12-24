import test from 'node:test';
import assert from 'node:assert/strict';
import { bySeason, compareVarieties, estimateYield, fertilizerGroup, forecastFarms, groupHarvests, harvestFrom, readHistory, testOnPast, varietyKey } from '../src/data/yieldForecast.ts';
import { analyseFarm, limitsOf, NOT_ENOUGH, pestReports, stockFor } from '../src/data/cropAnalysis.ts';
import { onlyKnownNumbers } from '../api/crop-summary.ts';

const now = new Date('2026-12-24T04:00:00Z'), WET = 'Wet Season (WS) 2025', NEXT = 'Wet Season (WS) 2026', DRY = 'Dry Season (DS) 2026';
const record = (season, variety, mt, extra = {}) => ({ id: season, season, seedVariety: variety, seedType: 'INBRED', plantingDate: season === DRY ? '2025-12-10' : season === WET ? '2025-06-10' : '2026-06-10', actualHarvestDate: season === DRY ? '2026-04-05' : season === WET ? '2025-10-05' : '2026-10-05',
  harvestedAreaHa: 1, actualProductionVolumeMt: mt, productionStatus: 'Harvest Completed', recordedAt: '2026-10-06T00:00:00Z', ...extra });
let n = 0;
const farm = (records, extra = {}) => { n++; return { tagNumber: `T${n}`, farmerGroupId: `F${n}`, raiserName: `SAMPLE ${n}`, barangay: 'Catmon', areaHa: 1, ecosystem: 'Irrigated Lowland (NIA)', parcelVerificationStatus: 'Verified by MAO', lat: 10 + n / 1000, lng: 125, seasonalRecords: records, ...extra }; };
const read = (parcels) => readHistory(parcels, (parcel) => parcel.barangay === 'Mercedes' ? 'Coastal' : 'Upland', now);
const five = (season, variety, mt, extra) => Array.from({ length: 5 }, () => farm([record(season, variety, mt, extra)]));

test('one variety written three ways is counted once', () => {
  assert.deepEqual(['222', 'RC222', 'NSIC Rc 222 (Tubigan 18)', 'nsic rc222'].map(varietyKey), Array(4).fill('RC 222'));
  assert.equal(varietyKey('NSIC 666H (Jackpot 102)'), 'RC 666H');
  assert.equal(varietyKey('Bigante'), 'BIGANTE');
  assert.deepEqual(['Not recorded', '', 'UNKNOWN / Traditional'].map(varietyKey), ['', '', '']);
  assert.equal(fertilizerGroup('Urea 46-0-0 + complete'), 'Complete (14-14-14) and Urea (46-0-0)');
});
test('records with a wrong unit, area, date or copy never reach the estimate', () => {
  const bad = [[{ actualProductionVolumeMt: 90 }, /metric tons/], [{ harvestedAreaHa: 0 }, /area/], [{ harvestedAreaHa: undefined }, /area/], [{ actualProductionVolumeMt: 0 }, /volume/], [{ harvestedAreaHa: 3, actualProductionVolumeMt: 12 }, /larger than the farm/],
    [{ actualHarvestDate: '2025-05-01' }, /before it was planted/], [{ actualHarvestDate: '2025-06-20' }, /not possible/], [{ actualHarvestDate: '2027-02-01', plantingDate: '2026-10-01' }, /future/], [{ actualProductionBags: 10 }, /do not agree/], [{ season: '' }, /season/]];
  for (const [extra, reason] of bad) { const { harvests, problems } = read([farm([record(WET, '222', 4, extra)])]); assert.equal(harvests.length, 0, String(reason)); assert.match(problems[0].reason, reason); }
  const twice = read([farm([record(WET, '222', 4)], { farmerGroupId: 'X' }), farm([record(WET, '222', 4)], { farmerGroupId: 'X' })]);
  assert.deepEqual([twice.harvests.length, twice.problems[0].reason], [1, 'Saved twice']);
});
test('standing crops are not harvests and damaged crops are counted apart', () => {
  const history = read([farm([record(WET, '222', 5, { productionStatus: 'Standing Crop' })]), farm([record(WET, '222', 0, { productionStatus: 'Crop Failure / Damaged', harvestedAreaHa: undefined })]), farm([record(WET, '222', 4)])]);
  assert.deepEqual([history.harvests.length, history.losses.length, history.standing, history.problems.length], [1, 1, 1, 0]);
  assert.equal(groupHarvests(history, 'variety')[0].lossRate, 0.5);
});
test('yield is total volume over total area, and the sack weight is a setting', () => {
  const parcels = [farm([record(WET, '222', 2)]), farm([record(WET, '222', 2)]), farm([record(WET, '222', 2)]), farm([record(WET, '222', 2)]), farm([record(WET, '222', 24, { harvestedAreaHa: 4 })], { areaHa: 4 })];
  const estimate = estimateYield(read(parcels), { kind: 'Wet', variety: 'RC 222', water: 'irrigated', barangay: 'Catmon' });
  assert.equal(estimate.yield, 4); assert.ok(estimate.low <= 4 && estimate.high >= 4);
  assert.deepEqual(harvestFrom(1, 4.5, 50), { mt: 4.5, kg: 4500, sacks: 90 });
  assert.equal(harvestFrom(1, 4.5, 45).sacks, 100);
});
test('too few harvests, another season or upland rice give no estimate', () => {
  const target = { kind: 'Wet', variety: 'RC 222', water: 'irrigated', barangay: 'Catmon' };
  assert.equal(estimateYield(read(five(WET, '222', 4).slice(0, 4)), target), null);
  const one = five(WET, '222', 4).map((parcel) => ({ ...parcel, farmerGroupId: 'ONE' }));
  assert.equal(estimateYield(read(one.map((parcel, i) => ({ ...parcel, seasonalRecords: [record(WET, '222', 4 + i / 10)] }))), target), null, 'One grower is not enough');
  assert.equal(estimateYield(read(five(DRY, '222', 4)), target), null);
  assert.equal(estimateYield(read(five(WET, '222', 4)), { ...target, water: 'upland' }), null);
  const other = estimateYield(read(five(WET, '160', 4)), target);
  assert.equal(other.sameVariety, false); assert.match(other.scope, /any variety/);
});
test('the best variety is not simply the most planted one, and one alone is not a comparison', () => {
  const common = [...five(WET, '160', 3), ...five(WET, '160', 3.1), ...five(WET, '160', 3.2)], better = five(WET, '222', 5);
  assert.equal(compareVarieties(read([...common, ...better]), { kind: 'Wet', water: 'irrigated' }).pick.name, 'Rc 222');
  const damaged = Array.from({ length: 10 }, () => farm([record(WET, '222', 0, { productionStatus: 'Crop Failure / Damaged' })]));
  assert.equal(compareVarieties(read([...common, ...better, ...damaged]), { kind: 'Wet', water: 'irrigated' }).pick.name, 'Rc 160');
  assert.equal(compareVarieties(read(common), { kind: 'Wet', water: 'irrigated' }).pick, null);
});
test('the municipal forecast lists every farm it leaves out', () => {
  const history = read(five(WET, '222', 4)), standing = (extra = {}, parcel = {}) => farm([record(NEXT, '222', 0, { productionStatus: 'Standing Crop', actualHarvestDate: undefined, ...extra })], parcel);
  const good = standing({}, { areaHa: 2 });
  const parcels = [good, standing({}, { areaHa: 25 }), standing({}, { areaHa: 0 }), standing({}, { parcelVerificationStatus: 'Pending Verification' }), standing({}, { lat: good.lat }), standing({}, { ecosystem: 'Upland Rice' }), farm([]), farm([], { isArchived: true })];
  const forecast = forecastFarms(parcels, history, { season: NEXT, planted: true, unverified: false });
  assert.deepEqual([forecast.rows.length, forecast.area, forecast.typical], [1, 2, 8]);
  assert.equal(forecast.excluded.reduce((sum, row) => sum + row.farms.length, 0), 6);
  assert.equal(forecastFarms(parcels, history, { season: NEXT, planted: true, unverified: true }).rows.length, 2);
  assert.equal(forecastFarms(parcels, history, { season: NEXT, planted: false, unverified: false }).rows.length, 2);
});
test('testing on the past uses earlier seasons only', () => {
  const tested = testOnPast(read([...five(WET, '222', 4), ...five(NEXT, '222', 5)]));
  assert.deepEqual([tested.points.length, tested.points[0].predicted, tested.error], [5, 4, 1]);
  assert.deepEqual(bySeason(read([...five(NEXT, '222', 5), ...five(WET, '222', 4)])).map((row) => row.name), ['Wet 2025', 'Wet 2026']);
});
test('a farm analysis gives amounts only where the guide supports them', () => {
  const history = read([...five(WET, '222', 4), ...five(WET, '160', 3)]);
  const analyse = (parcel, season = NEXT) => analyseFarm({ parcel, season, history, reports: [], days: [], land: 'Upland', now });
  const plain = analyse(farm([]));
  assert.equal(plain.estimate.yield, 4); assert.equal(plain.seed.name, 'Rc 222'); assert.match(plain.fertilizer.quantity, /kg/);
  for (const parcel of [farm([], { ecosystem: 'Rainfed Lowland' }), farm([], { ecosystem: 'Upland Rice' }), farm([record(NEXT, 'Bigante', 0, { seedType: 'HYBRID', productionStatus: 'Standing Crop', plantingDate: '2026-12-01' })])])
    assert.match(analyse(parcel).fertilizer.quantity, /No amount/);
  // A recommended hybrid must not get the amounts written for inbred rice.
  const hybrid = analyseFarm({ parcel: farm([]), season: NEXT, history: read([...five(WET, 'Bigante', 6, { seedType: 'HYBRID' }), ...five(WET, '160', 3)]), reports: [], days: [], land: 'Upland', now });
  assert.equal(hybrid.seed.type, 'Hybrid'); assert.match(hybrid.fertilizer.quantity, /No amount/);
  const upland = analyse(farm([], { ecosystem: 'Upland Rice' }));
  assert.equal(upland.estimate, null); assert.equal(upland.seed.name, ''); assert.ok(limitsOf(upland).includes(NOT_ENOUGH));
  assert.equal(analyse(farm([], { areaHa: 40 })).estimate, null);
  assert.match(analyse(farm([record(WET, '222', 4, { fieldNotes: { 'Soil test result': 'N low, P medium' } })])).fertilizer.quantity, /soil test/);
});
test('ruled out pests are ignored and the reference stock matches by product', () => {
  const check = (status, result = 'Rice blast') => ({ kind: 'Pest', parcel_id: 'T1', barangay: 'Catmon', result, checked_at: '2026-12-01T00:00:00Z', status });
  assert.deepEqual(pestReports([], [check('Ruled out'), check('Confirmed', 'Tungro')], now).map((row) => row.name), ['Tungro']);
  assert.equal(stockFor('46-0-0 (Urea)', [{ item: 'UREA', category: 'Fertilizer' }], 'Fertilizer'), true);
  assert.equal(stockFor('Rc 222', [{ item: 'RC 160', category: 'Seed' }], 'Seed'), false);
  assert.equal(stockFor('BIGANTE', [{ item: 'CERTIFIED SEED', category: 'Seed' }], 'Seed'), false);
  assert.equal(stockFor('BIGANTE', [{ item: 'Bigante Plus', category: 'Seed' }], 'Seed'), true);
});
test('an AI summary with an unknown number is refused', () => {
  assert.equal(onlyKnownNumbers('About 1,200.5 MT from 14 farms.', ['1200.5 MT', '14 farms']), true);
  assert.equal(onlyKnownNumbers('Apply 120 kg.', ['14 farms']), false);
});
