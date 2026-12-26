import { test } from 'node:test';
import assert from 'node:assert/strict';
import { barangayTotals, supplyPlan } from '../src/data/aidSummary.ts';
import { farmerAid } from '../src/data/aidPriority.ts';
import { distributionBoard } from '../src/data/distributionBoard.ts';

const farm = (id, areaHa, barangay = 'Catmon', group = id) => ({ tagNumber: id, farmerGroupId: group, raiserName: 'FARMER ' + group, barangay, areaHa, seasonalRecords: [] });
const none = { releases: [], history: [], claims: [] };
const program = (id, date, extra = {}) => ({ id, title: id, category: 'Seedlings / Seeds', targetBarangay: 'All Barangays', defaultQuantity: '2 bags / ha', distributionDate: date, ...extra });

test('the need follows the program rate and names farms without a size', () => {
  const need = (defaultQuantity, sizes, rules) => { const [row] = supplyPlan({ ...none, parcels: sizes.map((size, i) => farm('F' + i, size)), stock: [], programs: [program('P', '', { defaultQuantity, rules })] }); return [row.unit, row.need, row.unknown]; };
  assert.deepEqual(need('2 bags / ha', [1, 0.5, 0]), ['bag', 3, 1]);
  assert.deepEqual(need('2 bags / ha', [1, 1.3, 40], { maxPerFarmer: 2 }), ['bag', 4, 1]);
  assert.deepEqual(need('1 pack', [1]), ['pack', 1, 0]);
  assert.deepEqual(need('As approved', [1]), ['', null, 0]);
});

test('programs share one supply, earliest release first', () => {
  const parcels = [farm('A', 1), farm('B', 1)];
  const plan = supplyPlan({ ...none, parcels, programs: [program('Late', '2027-02-01'), program('Early', '2027-01-01')],
    stock: [{ item: 'RC222', category: 'Seed', unit: 'bag', quantity: 5 }, { item: 'UREA', category: 'Fertilizer', unit: 'bag', quantity: 50 }] });
  assert.deepEqual(plan.map((row) => [row.program.id, row.need, row.ready, row.short]), [['Early', 4, 4, 0], ['Late', 4, 1, 3]]);
});

test('cash and packs have no single stock to compare', () => {
  const [row] = supplyPlan({ ...none, parcels: [farm('A', 1)], stock: [], programs: [program('Cash', '', { category: 'Cash / Voucher', defaultQuantity: '1000 pesos' })] });
  assert.deepEqual([row.farmers, row.need, row.short], [1, null, null]);
});

test('a farmer with several releases counts once in a barangay', () => {
  const entry = (farmer, category, barangay = 'Tubod') => ({ farmer, category, barangay });
  assert.deepEqual(barangayTotals([entry('A', 'Fertilizer'), entry('A', 'Fertilizer'), entry('A', 'Seedlings / Seeds'), entry('B', 'Fertilizer'), entry('C', 'Fertilizer', 'Catmon')]),
    [{ name: 'Tubod', farmers: 2, kinds: [1, 2, 0, 0, 0] }, { name: 'Catmon', farmers: 1, kinds: [0, 1, 0, 0, 0] }]);
});

test('an early morning release keeps its date in the Philippines', () => {
  // 6:30 AM on December 24 in Manila is still December 23 in UTC.
  const release = { id: 'R', entry_type: 'Release', parcel_id: 'A', program_id: 'P', category: 'Seed', item: 'RC222', quantity: 1, unit: 'bag', recorded_at: '2026-12-23T22:30:00+00:00' };
  const sources = { ...none, releases: [release] }, parcels = [farm('A', 1)];
  assert.equal(distributionBoard({ ...sources, parcels, stock: [], program: program('P', '') }).received[0].items[0].date, '2026-12-24');
  assert.equal(farmerAid(parcels[0], parcels, sources)[0].date, '2026-12-24');
});
