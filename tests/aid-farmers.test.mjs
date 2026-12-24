import assert from 'node:assert/strict';
import test from 'node:test';
import { aidByFarmer } from '../src/data/aidFarmers.ts';

const lot = (tagNumber, farmerGroupId, extra = {}) => ({ tagNumber, farmerGroupId, raiserName: 'FARMER ' + farmerGroupId, barangay: 'Tubod', swineNameOrId: 'NO RSBSA', ...extra });
const line = (parcelTag, inputType, dateGiven, itemGiven = 'x') => ({ id: parcelTag + dateGiven, parcelTag, ownerName: 'OLD NAME', barangay: 'Catmon', inputType, itemGiven, quantityGiven: '1 bag', dateGiven });

test('every farmer has one row, whatever the number of lots', () => {
  const rows = aidByFarmer([lot('A1', 'A'), lot('A2', 'A'), lot('B1', 'B')], [line('A1', 'Fertilizer', '2026-01-01', 'old'), line('A2', 'Fertilizer', '2026-05-01', 'new'), line('A2', 'Cash / Voucher', '')]);
  assert.deepEqual(rows.map((row) => [row.key, row.count, row.last]), [[rows[0].key, 3, '2026-05-01'], [rows[1].key, 0, '']]);
  assert.equal(rows[0].fertilizer.itemGiven, 'new');
  assert.equal(rows[0].other.dateGiven, '');
  assert.equal(rows[0].seed, undefined);
});

test('archived and deleted farmers stay visible only when they received', () => {
  const rows = aidByFarmer([lot('A1', 'A', { isArchived: true }), lot('C1', 'C', { isArchived: true })], [line('A1', 'Seedlings / Seeds', '2026-01-01'), line('GONE', 'Fertilizer', '2025-01-01')]);
  assert.deepEqual(rows.map((row) => [row.name, row.listed, !!row.parcel]), [['OLD NAME', false, true], ['OLD NAME', false, false]]);
});
