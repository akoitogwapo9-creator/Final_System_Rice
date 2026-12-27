import assert from 'node:assert/strict';
import test from 'node:test';
import { mobileNumber, textLink, textList, textParts } from '../src/data/farmerTexts.ts';

test('mobile numbers are read the way people write them', () => {
  assert.equal(mobileNumber('0900 000 0001'), '09000000001'); assert.equal(mobileNumber('+63 900-000-0001'), '09000000001'); assert.equal(mobileNumber('9000000001'), '09000000001');
  for (const wrong of ['', undefined, '0900', '12345678901', 'none']) assert.equal(mobileNumber(wrong), '');
});
test('a farmer with several farms gets one text, and nobody without a number is lost', () => {
  const row = (raiserName, contactNumber, barangay = 'Catmon', isArchived = false) => ({ raiserName, contactNumber, barangay, isArchived });
  const list = textList([row('A', '09000000001'), row('A', '09000000001', 'Tubod'), row('B', '09000000001'), row('C', ''), row('D', '09000000002'), row('D', ''), row('E', '09000000003', 'Catmon', true)]);
  assert.deepEqual(list.people.map((item) => [item.name, item.number]), [['A / B', '09000000001'], ['D', '09000000002']]); assert.deepEqual(list.without, ['C, Catmon']);
  assert.deepEqual(textList([row('A', '09000000001'), row('F', '09000000004', 'Tubod')], 'Tubod').people.map((item) => item.name), ['F']);
});
test('length and link', () => {
  assert.equal(textParts(''), 0); assert.equal(textParts('a'.repeat(160)), 1); assert.equal(textParts('a'.repeat(161)), 2); assert.equal(textParts('\u2019'.repeat(71)), 2);
  assert.equal(textLink('09000000001', 'Seed & rice?'), 'sms:09000000001?body=Seed%20%26%20rice%3F'); assert.equal(textLink('09000000001', 'Hi', true), 'sms:09000000001&body=Hi');
});
