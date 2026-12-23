import { test } from 'node:test';
import assert from 'node:assert/strict';
import { amountNeeded, barangayTotals, supplyPlan } from '../src/data/aidSummary.ts';
import { farmerAid } from '../src/data/aidPriority.ts';
import { distributionBoard } from '../src/data/distributionBoard.ts';

const farm = (id, areaHa, barangay = 'Catmon', group = id) => ({ tagNumber: id, farmerGroupId: group, raiserName: 'FARMER ' + group, barangay, areaHa, seasonalRecords: [] });
const none = { releases: [], history: [], claims: [] };
const program = (id, date, extra = {}) => ({ id, title: id, category: 'Seedlings / Seeds', targetBarangay: 'All Barangays', defaultQuantity: '2 bags / ha', distributionDate: date, ...extra });

test('the need follows the program rate and names farms without a size', () => {
  assert.deepEqual(amountNeeded('2 bags / ha', [{ parcel: farm('A', 1) }, { parcel: farm('B', 0.5) }, { parcel: farm('C', 0) }]), { unit: 'bag', amount: 3, unknown: 1 });
  assert.deepEqual(amountNeeded('1 pack', [{ parcel: farm('A', 0) }]), { unit: 'pack', amount: 1, unknown: 0 });
  assert.equal(amountNeeded('As approved', [{ parcel: farm('A', 1) }]), null);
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
    [{ name: 'Tubod', farmers: 2, kinds: [1, 2, 0, 0] }, { name: 'Catmon', farmers: 1, kinds: [0, 1, 0, 0] }]);
});

test('an early morning release keeps its date in the Philippines', () => {
  // 6:30 AM on December 24 in Manila is still December 23 in UTC.
  const release = { id: 'R', entry_type: 'Release', parcel_id: 'A', program_id: 'P', category: 'Seed', item: 'RC222', quantity: 1, unit: 'bag', recorded_at: '2026-12-23T22:30:00+00:00' };
  const sources = { ...none, releases: [release] }, parcels = [farm('A', 1)];
  assert.equal(distributionBoard({ ...sources, parcels, stock: [], program: program('P', '') }).received[0].items[0].date, '2026-12-24');
  assert.equal(farmerAid(parcels[0], parcels, sources)[0].date, '2026-12-24');
});
