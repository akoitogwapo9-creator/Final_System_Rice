import assert from 'node:assert/strict';
import test from 'node:test';
import { notStaff, readGoogleReturn } from '../src/utils/googleReturn.ts';

test('the address after Google is explained in plain words', () => {
  assert.deepEqual(readGoogleReturn('?login=1', ''), { back: false, note: '' });
  assert.deepEqual(readGoogleReturn('?login=1', '#access_token=a&token_type=bearer'), { back: true, note: '' });
  assert.match(readGoogleReturn('?login=1&error=access_denied', '').note, /cancelled/);
  assert.match(readGoogleReturn('', '#error=server_error&error_description=Unable+to+exchange').note, /did not finish/);
  assert.match(readGoogleReturn('', '#error=access_denied&error_code=signup_disabled&error_description=Signups+not+allowed').note, /not a staff account/);
  assert.match(notStaff('sample@example.test'), /^sample@example\.test is not a staff account/);
});
