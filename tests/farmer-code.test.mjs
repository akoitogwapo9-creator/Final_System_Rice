import test from 'node:test';
import assert from 'node:assert/strict';
import { codeId, makeLock, newAccessCode, openRecord, sealRecord } from '../src/data/farmerCode.ts';
import { cardCode, cardLink, showCode } from '../src/data/farmerCard.ts';
import { registerHooks } from 'node:module';
registerHooks({ resolve: (name, context, next) => { try { return next(name, context); } catch (error) { if (name.startsWith('.')) return next(name + '.ts', context); throw error; } } });
const { farmerRecord } = await import('../src/data/farmerRecord.ts');

test('only the right code opens a record, and an updated record opens with the same code', async () => {
  const code = newAccessCode(), other = newAccessCode();
  assert.match(code, /^[A-HJ-NP-Z2-9]{12}$/); assert.notEqual(code, other);
  const [mine, theirs] = await Promise.all([makeLock(code), makeLock(other)]);
  const rows = [{ ...mine, seal: await sealRecord(mine.pub, { farm: 'SAMPLE A' }) }, { ...theirs, seal: await sealRecord(theirs.pub, { farm: 'SAMPLE B' }) }];
  assert.deepEqual(await openRecord(code, rows), { farm: 'SAMPLE A' });
  assert.equal(await openRecord(newAccessCode(), rows), null);
  assert.equal(await codeId(code), mine.id);
  assert.ok(!JSON.stringify(rows).includes('SAMPLE') && !JSON.stringify(rows).includes(code), 'The public copy can be read without the code');
  await assert.rejects(openRecord(code, [{ ...rows[0], lock: theirs.lock }]), 'A record of somebody else opened');
  rows[0].seal = await sealRecord(mine.pub, { farm: 'SAMPLE A2' }); assert.deepEqual(await openRecord(code, rows), { farm: 'SAMPLE A2' });
});
test('a 12-letter code is read from the QR link and from typing', () => {
  assert.equal(showCode('ABCD2345WXYZ'), 'ABCD-2345-WXYZ'); assert.equal(cardCode(cardLink('ABCD2345WXYZ', 'https://example.test')), 'ABCD2345WXYZ'); assert.equal(cardCode(' abcd-2345-wxyz '), 'ABCD2345WXYZ'); assert.equal(cardCode('ABCD2345WXY'), '');
});
test('the farmer copy has only their own farms and items, and leaves out private details', () => {
  const farm = { tagNumber: 'A', raiserName: 'SAMPLE, FARMER', barangay: 'Catmon', areaHa: 1.5, variety: 'NSIC Rc 222', plantingDate: '2026-09-01', lat: 10.52345, lng: 125.16789, contactNumber: '09170000000', birthday: '1970-01-01', swineNameOrId: 'RSBSA-08-64', address: 'SAMPLE HOUSE', seasonalRecords: [{ plantingDate: '2026-09-01', actualHarvestDate: '2026-12-20' }] };
  const row = (over) => ({ entry_type: 'Release', parcel_id: 'A', recorded_at: '2026-12-01T20:00:00Z', item: 'UREA', quantity: 2, unit: 'bag', ...over });
  const out = farmerRecord([farm], [row(), row({ parcel_id: 'B', item: 'OTHER' }), row({ parcel_id: 'OLD', beneficiary_key: 'P', item: 'SEED' }), row({ item: 'RETURNED', reversed_at: '2026-12-02' }), row({ entry_type: 'Restock', item: 'STOCK' })], [{ parcelTag: 'A', itemGiven: 'OLDER', dateGiven: '2025-01-01' }, { parcelTag: 'B', itemGiven: 'NOT MINE' }], 'P');
  assert.deepEqual(out.assistance.map((item) => item.item), ['UREA', 'SEED', 'OLDER']); assert.equal(out.assistance[0].date, '2026-12-02'); assert.equal(out.assistance[0].amount, '2 bag');
  assert.equal(out.farms[0].finished, true); assert.deepEqual([out.farms[0].lat, out.farms[0].lng], [10.52, 125.17]);
  assert.doesNotMatch(JSON.stringify(out), /0917|1970|RSBSA-|SAMPLE HOUSE|52345/);
});
