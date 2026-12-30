import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ resolve: (name, context, next) => { try { return next(name, context); } catch (error) { if (name.startsWith('.')) return next(name + '.ts', context); throw error; } } });
const { mobileDigits, readMessage, textLink, writeMessage } = await import('../src/data/farmerMessage.ts');
const { farmerRecord } = await import('../src/data/farmerRecord.ts');

const message = { kind: 'Request', topic: 'Rice seed', farm: 'TEST-1', date: '2026-12-30', notes: 'Need 2 bags,\nthank you' };
test('staff read back exactly what the farmer wrote, also when a phone joins the lines', () => {
  const text = writeMessage(message, 'SAMPLE, FARMER'), read = { ...message, notes: 'Need 2 bags, thank you' };
  assert.deepEqual(readMessage(text), read); assert.deepEqual(readMessage(text.replaceAll('\n', '')), read); assert.deepEqual(readMessage('Fwd: ' + text.replaceAll('\n', ' ')), read);
  assert.equal(readMessage('Hello, I need seed'), null); assert.equal(readMessage(text.replace('Rice seed', 'Free money')), null); assert.equal(readMessage(text.replace('Request', 'Farm inspection')), null); assert.equal(readMessage(text.split('\nMessage')[0]), null);
});
test('the text link opens the office number with the whole message', () => {
  assert.equal(mobileDigits('091-2751-9124'), '09127519124'); assert.equal(mobileDigits('+63 912 751 9124'), '09127519124'); assert.equal(mobileDigits('(053) 555-1234'), ''); assert.equal(mobileDigits(''), '');
  assert.equal(textLink('09000000000', 'a & b\nc'), 'sms:+639000000000?&body=a%20%26%20b%0Ac');
});
test('the farmer sees an item once, and only the messages and answers of their own farms', () => {
  const farm = { tagNumber: 'A', raiserName: 'SAMPLE', barangay: 'Catmon' }, row = (over) => ({ id: 'r', kind: 'Request', topic: 'Rice seed', parcel_id: 'A', notes: 'x', status: 'Settled', happened_on: '2026-12-01', created_at: '2026-12-01', source: 'Farmer', assigned_to: 'STAFF NAME', steps: [{ id: 1, status: 'New', note: '', by_name: 'STAFF NAME', at: '1' }, { id: 2, status: 'Settled', note: 'Come on Friday', by_name: 'STAFF NAME', at: '2' }], ...over });
  const out = farmerRecord([farm], [], [{ id: 'hist::c1', parcelTag: 'A', itemGiven: 'SEED', dateGiven: '2026-12-23' }, { id: 'c1', parcelTag: 'A', claimed: true, itemGiven: 'SEED', claimedAt: '2026-12-23' }, { id: 'c2', parcelTag: 'A', claimed: true, itemGiven: 'UREA', claimedAt: '2026-12-24' }], 'P',
    [row(), row({ id: 'other', parcel_id: 'B' }), row({ id: 'office', kind: 'Farm inspection', source: 'Office' }), row({ id: 'place', parcel_id: null })]);
  assert.deepEqual(out.assistance.map((item) => item.item), ['UREA', 'SEED']);
  assert.deepEqual(out.reports.map((item) => item.id), ['r']); assert.deepEqual(out.reports[0].steps, [{ status: 'Settled', note: 'Come on Friday', at: '2' }]); assert.doesNotMatch(JSON.stringify(out), /STAFF NAME/);
});
