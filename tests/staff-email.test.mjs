import assert from 'node:assert/strict';
import test from 'node:test';
import { isStaffEmail } from '../src/utils/staffEmail.ts';

test('staff email accepts s and multi-part domains', () => {
  assert.ok(isStaffEmail('silago+staff@example.gov.ph'));
});

test('staff email requires a dotted domain and excludes whitespace', () => {
  for (const email of ['ana@abc', 'a b@example.org', 'a@a..ph', 'a@@example.ph', 'a@.ph']) {
    assert.equal(isStaffEmail(email), false, email);
  }
});
