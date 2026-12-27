import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { describeChange, stockDifferences, systemCheck } from '../src/data/systemCheck.ts';

const now = Date.parse('2026-12-26T08:00:00+08:00');
const server = { stock: [], orphans: 0, changes: 12, since: '2026-12-01T00:00:00Z' };
const fine = { server, reachable: true, waiting: 0, toCorrect: 0, unverified: 0, duplicates: 0, backupAt: now - 86400000, now };
const named = (input, name) => systemCheck({ ...fine, ...input }).find((row) => row.name === name);

test('a clean registry has nothing to do', () => {
  assert.ok(systemCheck(fine).every((row) => row.ok && !row.todo));
});
test('each problem says what to do', () => {
  const bad = systemCheck({ ...fine, server: { ...server, stock: [{ item: 'UREA', unit: 'bag', listed: 93, expected: 100 }], orphans: 1 }, waiting: 2, toCorrect: 1, unverified: 3, duplicates: 2, backupAt: 0 });
  assert.equal(bad.filter((row) => !row.ok).length, 7);
  assert.ok(bad.filter((row) => !row.ok).every((row) => row.todo));
  assert.match(bad.find((row) => row.name === 'Stock and releases').text, /UREA: the list says 93 bag, deliveries less releases give 100/);
});
test('stock is compared with deliveries less releases', () => {
  const urea = { item: 'UREA', category: 'Fertilizer', unit: 'bag' }, log = [{ ...urea, entry_type: 'Restock', quantity: 10 }, { ...urea, entry_type: 'Release', quantity: 2.5 }, { ...urea, entry_type: 'Request', quantity: 4 }];
  assert.deepEqual(stockDifferences([{ ...urea, quantity: '7.5' }], log), []);
  assert.deepEqual(stockDifferences([{ ...urea, quantity: 8 }], log), [{ item: 'UREA', unit: 'bag', listed: 8, expected: 7.5 }]);
  assert.deepEqual(stockDifferences([], log), [{ item: 'UREA', unit: 'bag', listed: 0, expected: 7.5 }]);
});
test('a check that could not run is never shown as in order', () => {
  assert.equal(named({ server: null }, 'Stock and releases').ok, false);
  assert.equal(named({ server: { ...server, changes: null } }, 'History of changes').ok, false);
  assert.equal(named({ server: { ...server, changes: null } }, 'Stock and releases').ok, true);
  assert.equal(named({ server: null, reachable: false }, 'Database').ok, false);
});
test('a backup is due after seven days, and a wrong clock does not break it', () => {
  assert.equal(named({ backupAt: now - 6 * 86400000 }, 'Backup').ok, true);
  assert.equal(named({ backupAt: now - 7 * 86400000 }, 'Backup').ok, false);
  assert.equal(named({ backupAt: now + 86400000 }, 'Backup').ok, true);
});
test('changes are written in plain words', () => {
  const entry = { id: 1, recorded_at: '', actor_name: 'Admin', target_table: 'farmers', target_id: 'T1', action: 'UPDATE', changed_fields: ['area_ha', 'contact_number', 'lat', 'lng', 'gps_internal'], changes: { area_ha: [1.5, 2] }, farmer: 'SAMPLE, FARMER' };
  assert.deepEqual(describeChange(entry), { module: 'Farm record', record: 'SAMPLE, FARMER', action: 'Changed', detail: 'Area in hectares: 1.5 to 2. Also changed: phone number, map location' });
  assert.equal(describeChange({ ...entry, action: 'INSERT', changes: null }).detail, '');
  assert.deepEqual(describeChange({ ...entry, target_table: 'system_settings', target_id: 'silago_subsidy_programs', farmer: null, changed_fields: ['value'], changes: null }), { module: 'Assistance programs', record: '', action: 'Changed', detail: '' });
});
test('the site sends its protection headers', () => {
  const headers = Object.fromEntries(JSON.parse(readFileSync('vercel.json', 'utf8')).headers[0].headers.map((row) => [row.key, row.value]));
  const script = headers['Content-Security-Policy'].split('; ').find((part) => part.startsWith('script-src'));
  assert.equal(script, "script-src 'self'");
  assert.equal(headers['X-Content-Type-Options'], 'nosniff');
});
