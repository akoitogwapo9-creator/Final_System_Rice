import test from 'node:test';
import assert from 'node:assert/strict';
import { distributionBoard } from '../src/data/distributionBoard.ts';
import { suggestedAmount } from '../src/data/aidPriority.ts';
import { aidRules, DEFAULT_RULES, programWarnings } from '../src/data/aidRules.ts';
import { fairShares } from '../src/data/allocation.ts';

const now = new Date('2026-12-23T04:00:00Z');
const program = { id: 'P', category: 'Fertilizer', targetBarangay: 'All Barangays', defaultQuantity: '2 bags / ha' };
const farm = (n, areaHa = 1, barangay = 'Catmon', more = {}) => ({ tagNumber: 'T' + n, farmerGroupId: 'F' + n, raiserName: 'Farmer ' + n, barangay, areaHa, lat: 10 + n / 10, lng: 125, farmerVerificationStatus: 'Verified by MAO', ...more });
const given = (n, date, inputType = 'Fertilizer', programId = 'OLD', more = {}) => ({ id: `h${n}${date}${programId}${inputType}`, programId, parcelTag: 'T' + n, ownerName: 'Farmer ' + n, barangay: 'Catmon', inputType, itemGiven: 'X', quantityGiven: '2 bags', dateGiven: date, ...more });
const bags = (quantity) => [{ category: 'Fertilizer', unit: 'bag', quantity }];
const run = (parcels, { rules, history = [], ...options } = {}) => distributionBoard({ program: { ...program, rules }, parcels, releases: [], claims: [], history, stock: bags(1000), now, ...options });
const row = (board, n) => board.rows.find((item) => item.key === 'F' + n);
const change = (id, n, action, more = {}) => ({ id, program_id: 'P', parcel_id: 'T' + n, action, reason: 'Checked in the field', changed_by: 'Admin', changed_at: '2026-12-22', ...more });

test('the amount follows the area, the portions and the limit per farmer', () => {
  assert.equal(suggestedAmount('2 bags / ha', 1.3, 'bag', { portions: 'whole' }), 3);
  assert.equal(suggestedAmount('2 bags / ha', 1.3, 'bag', { portions: 'half' }), 2.5);
  assert.equal(suggestedAmount('2 bags / ha', 1.3, 'bag', { portions: 'exact' }), 2.6);
  assert.equal(suggestedAmount('2 bags / ha', 0.06, 'bag', { portions: 'whole' }), 1);
  assert.equal(suggestedAmount('2 bags / ha', 9, 'bag', { portions: 'whole', maxPerFarmer: 5 }), 5);
  assert.equal(suggestedAmount('6 bags', 1, 'bag', { maxPerFarmer: 5 }), 5);
});

test('all lots of a farmer count, but only those inside the target barangay', () => {
  const lots = [farm(1, 1), farm(1, 2, 'Tubod', { tagNumber: 'T1b', lat: 12 })];
  assert.equal(row(run(lots), 1).amount, 6);
  assert.equal(row(distributionBoard({ program: { ...program, targetBarangay: 'Tubod' }, parcels: lots, releases: [], claims: [], history: [], stock: bags(10), now }), 1).amount, 4);
});

test('levels follow what was received inside the period', () => {
  const board = run([1, 2, 3, 4, 5].map((n) => farm(n)), { history: [given(2, '2026-10-01', 'Cash / Voucher'), given(3, '2026-04-01'), given(4, '2026-11-01'), given(5, '2024-01-01')] });
  assert.deepEqual([1, 2, 3, 4, 5].map((n) => row(board, n).level), ['High', 'Medium', 'Low', 'Low', 'High']);
  assert.deepEqual([row(board, 3).status, row(board, 4).status], ['Suggested', 'Check first']);
  assert.equal(row(run([farm(3)], { history: [given(3, '2026-04-01')], rules: { periodMonths: 6 } }), 3).level, 'High');
});

test('a 100 hectare farm is held until someone confirms it', () => {
  const parcels = [farm(1, 100), farm(2)];
  const held = run(parcels);
  assert.deepEqual([row(held, 1).level, row(held, 1).status, row(held, 1).stop, row(held, 1).amount], ['For verification', 'Check first', true, null]);
  assert.equal(held.totals.planned, 2);
  const cleared = run(parcels, { changes: [change(1, 1, 'Verified')], rules: { maxPerFarmer: 20 } });
  assert.deepEqual([row(cleared, 1).status, row(cleared, 1).amount], ['Suggested', 20]);
});

test('a farm without an area cannot be cleared when the rate is per hectare', () => {
  const board = run([farm(1, 0)], { changes: [change(1, 1, 'Verified')] });
  assert.deepEqual([row(board, 1).level, row(board, 1).stop], ['For verification', true]);
});

test('the plan never passes the stock, and nobody is served without stock', () => {
  const parcels = Array.from({ length: 30 }, (_, i) => farm(i + 1, 0.5 + (i % 5) / 2, ['Catmon', 'Tubod', 'Imelda'][i % 3]));
  for (const quantity of [0, 1, 7, 23, 500]) {
    const { totals } = run(parcels, { stock: bags(quantity) });
    assert.ok(totals.planned <= quantity, `${totals.planned} of ${quantity}`);
    assert.equal(totals.remaining, quantity - totals.planned);
  }
  assert.equal(run(parcels, { stock: [] }).totals.planned, 0);
});

test('each barangay gets its share, counting what it already received', () => {
  const parcels = Array.from({ length: 20 }, (_, i) => farm(i + 1, 0.5, i < 10 ? 'Catmon' : 'Tubod'));
  const first = run(parcels, { stock: bags(10) });
  assert.deepEqual(first.barangays.map((item) => [item.name, item.eligible, item.fair, item.planned]), [['Catmon', 10, 5, 5], ['Tubod', 10, 5, 5]]);
  const later = run(parcels, { stock: bags(6), history: [1, 2, 3, 4].map((n) => given(n, '2026-12-20', 'Fertilizer', 'P', { quantityGiven: '1 bag' })) });
  assert.deepEqual(later.barangays.map((item) => [item.released, item.planned, item.fair]), [[4, 1, 5], [0, 5, 5]]);
});

test('what a barangay cannot use goes to the next farmers in the list', () => {
  const parcels = [farm(1, 0.5, 'Tubod'), ...Array.from({ length: 9 }, (_, i) => farm(i + 2, i < 4 ? 40 : 0.5))];
  const board = run(parcels, { stock: bags(6) });
  assert.equal(board.totals.planned, 6);
  const recent = [given(1, '2026-10-01', 'Fertilizer', 'OLD', { barangay: 'Tubod' }), given(2, '2026-10-01', 'Fertilizer', 'OLD', { barangay: 'Tubod' })];
  const spare = run([farm(1, 0.5, 'Tubod'), farm(2, 0.5, 'Tubod'), farm(3, 0.5), farm(4, 0.5)], { stock: bags(2), history: recent });
  assert.deepEqual(spare.rows.filter((item) => item.status === 'Suggested').map((item) => item.spare).sort(), [false, true]);
});

test('left-over units go by remainder and draw, not by the order of names', () => {
  const place = (name, weight, draw, done = 0) => ({ name, weight, draw, done });
  assert.deepEqual([...fairShares(1, [place('A', 1, 9), place('B', 1, 2)], 1)].sort(), [['A', 0], ['B', 1]]);
  assert.deepEqual([...fairShares(4, [place('A', 1, 1, 10), place('B', 1, 2)], 1)], [['B', 4]]);
  assert.equal(fairShares(5, [], 1).size, 0);
});

test('someone already past the share in every place does not hang the split', () => {
  assert.deepEqual([...fairShares(0, [{ name: 'A', weight: 1, done: 4, draw: 1 }, { name: 'B', weight: 1, done: 4, draw: 2 }], 1).values()], [0, 0]);
});

test('manual changes move a farmer, carry the reason, and the newest one wins', () => {
  const parcels = [1, 2, 3, 4].map((n) => farm(n, n));
  assert.equal(run(parcels, { stock: bags(8) }).rows[0].key, 'F1');
  assert.equal(run(parcels, { stock: bags(8), changes: [change(1, 4, 'First')] }).rows[0].key, 'F4');
  const out = row(run(parcels, { changes: [change(1, 1, 'Exclude')] }), 1);
  assert.deepEqual([out.level, out.status], ['Ineligible', 'Not eligible']);
  assert.match(out.hold, /Admin: Checked in the field/);
  assert.equal(row(run(parcels, { changes: [change(2, 1, 'Rules'), change(1, 1, 'Exclude')] }), 1).level, 'High');
  assert.equal(row(run(parcels, { changes: [change(1, 1, 'Exclude', { program_id: 'OTHER' })] }), 1).level, 'High');
});

test('program requirements make a farmer ineligible with a reason', () => {
  const board = run([farm(1, 4), farm(2, 1, 'Catmon', { swineNameOrId: '08-64-1' }), farm(3, 1)], { rules: { maxFarmHa: 3, needRsbsa: true } });
  assert.deepEqual([1, 2, 3].map((n) => row(board, n).level), ['Ineligible', 'High', 'Ineligible']);
  assert.deepEqual([board.totals.eligible, board.totals.ineligible], [1, 2]);
});

test('the totals agree with each other and with the records', () => {
  const board = run([farm(1), farm(2), farm(3, 100), farm(4, 1, 'Tubod')], { stock: bags(3), history: [given(1, '2026-12-01', 'Fertilizer', 'P')] });
  const { totals } = board;
  assert.equal(totals.eligible, totals.served + totals.notYet);
  assert.deepEqual([totals.eligible, totals.served, totals.verify, totals.released, totals.onHand, totals.planned, totals.remaining, totals.percent, totals.barangaysServed, totals.barangays], [3, 1, 1, 2, 3, 2, 1, 33, 1, 2]);
  assert.equal(board.barangays.reduce((sum, item) => sum + item.received, 0), totals.served);
});

test('bad saved rules fall back to the defaults', () => {
  assert.deepEqual(aidRules(undefined), DEFAULT_RULES);
  assert.deepEqual(aidRules({ checkHa: -4, points: ['x', 30], portions: 'any', maxPerFarmer: '', periodMonths: null }), { ...DEFAULT_RULES, points: [40, 30, 15, 15, 10] });
});

test('program dates are compared with the season and today', () => {
  const base = { status: 'Active', season: 'Dry Season (DS) 2027', distributionDate: '2027-01-10', defaultQuantity: '2 bags / ha', category: 'Fertilizer' };
  assert.deepEqual(programWarnings(base, '2026-12-26'), []);
  assert.equal(programWarnings({ ...base, distributionDate: '2026-12-01' }, '2026-12-26').length, 1);
  assert.match(programWarnings({ ...base, distributionDate: '2027-08-01' }, '2026-12-26')[0], /outside the season/);
  assert.match(programWarnings({ ...base, defaultQuantity: 'As needed' }, '2026-12-26')[0], /cannot be computed/);
  assert.deepEqual(programWarnings({ ...base, status: 'Completed', distributionDate: '2026-12-01' }, '2026-12-26'), []);
});
