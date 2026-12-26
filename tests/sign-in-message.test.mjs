import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { signInMessage } from '../src/utils/signInMessage.ts';

test('only a failed request blames the connection', () => {
  assert.match(signInMessage(new TypeError('Failed to fetch')), /connection/);
  for (const message of ['Staff account service is unavailable.', 'Unable to reach the staff account service.'])
    assert.match(signInMessage(new Error(message)), /service is not working/);
  assert.match(signInMessage(new Error('Too many attempts. Wait 15 minutes.')), /Wait 15 minutes/);
});
test('an empty registry shows no made-up update date', () => {
  const board = readFileSync('src/components/FarmerBoard.tsx', 'utf8');
  assert.match(board, /stats\.updated\?t\('Active registry · Last farm update'\)/);
  assert.match(board, /t\('No farms recorded yet'\)/);
});
