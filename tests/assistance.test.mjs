import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calm, aidTotals, amountText, answerOf, answerTone, forToday, itemTotals, nextStep, peopleTotals, programLabel, batchState, emptyItem, itemPayload, itemProblem, programKind, rateText, AID_STATUSES } from '../src/data/assistance.ts';

const line = (extra) => ({ item: 'I', received: 0, remaining: 4, reserved: null, can_give: 0, status: 'Unclaimed', ...extra });

test('each item is counted on its own', () => {
  const total = aidTotals([line({ status: 'Fully Claimed', received: 4, remaining: 0 }), line({ item: 'J', status: 'Waiting for Stock' }), line({ status: 'Partially Claimed', received: 2, remaining: 2, can_give: 2 }), line({ status: 'Reserved', reserved: 4, can_give: 4 }), line({ status: 'Ineligible' })]);
  assert.deepEqual(total, { eligible: 4, full: 1, partial: 1, unserved: 2, waiting: 1, reserved: 1, percent: 25 });
  assert.equal(aidTotals([]).percent, 0);
});

test('reserved farmers are found and come first on the giving day', () => {
  const ready = line({ id: 'ready', status: 'Ready to Claim', reserved: 4, can_give: 4 }), open = line({ id: 'open', can_give: 4 }), waits = line({ id: 'waits', status: 'Waiting for Stock' }), done = line({ id: 'done', status: 'Fully Claimed', received: 4, remaining: 0 });
  assert.deepEqual([done, waits, open, ready].map(answerOf), ['Fully released', 'Waiting', 'Can receive now', 'Can receive now']);
  assert.deepEqual(forToday([done, waits, open, ready]).map((item) => item.id), ['ready', 'open', 'waits', 'done']);
});

test('a farmer with two items is one person', () => {
  const lines = [line({ farmer_key: 'A', status: 'Fully Claimed', received: 4, remaining: 0 }), line({ farmer_key: 'A', status: 'Waiting for Stock' }), line({ farmer_key: 'B', can_give: 4 }), line({ farmer_key: 'B', status: 'Waiting for Stock' }), line({ farmer_key: 'C', status: 'Fully Claimed', received: 4, remaining: 0 }), line({ farmer_key: 'D', status: 'Pending Verification' })];
  assert.deepEqual(peopleTotals(lines), { farmers: 4, ready: 1, waiting: 1, finished: 1, stopped: 1 });
});

test('one next step for each moment of a program', () => {
  const item = { id: 'I', category: 'Seed', listed: 2 }, at = (status, items, lines) => nextStep({ status, items }, lines).do, waits = line({ status: 'Waiting for Stock' }), done = line({ status: 'Fully Claimed', received: 4, remaining: 0 });
  assert.equal(at('Active', [{ ...item, listed: 0 }], []), 'approve');
  assert.equal(at('Draft', [{ ...item, listed: 0 }], []), 'approve'); assert.equal(at('Draft', [item], [waits]), 'send'); assert.equal(at('Pending Review', [item], [waits]), 'review'); assert.equal(at('Approved', [item], [waits]), 'start'); assert.equal(at('Cancelled', [item], [waits]), 'none');
  assert.equal(at('Temporarily Out of Stock', [item], [waits]), 'edit');
  assert.equal(at('Active', [item], [waits, line({ can_give: 4 })]), 'give');
  assert.equal(at('Active', [item], [waits, done]), 'stock');
  assert.equal(at('Active', [item], [line({ status: 'Pending Verification', hold: 'Check' })]), 'check');
  assert.equal(at('Active', [item], [done]), 'finish');
  assert.equal(at('Closed', [item], [waits]), 'none');
  assert.equal(at('Active', [{ ...item, category: 'Pesticide', listed: 0 }], []), 'none');
});

test('no rate is assumed and pesticide needs a limit and a visit period', () => {
  assert.match(itemProblem(emptyItem()), /name/);
  assert.match(itemProblem({ ...emptyItem(), generic: 'Rc 222' }), /approved rate/);
  assert.equal(itemProblem({ ...emptyItem(), generic: 'Rc 222', rate: '2' }), '');
  assert.match(itemProblem({ ...emptyItem(), generic: 'Rc 222', rate: '2', min: '3', max: '1' }), /less than/);
  const pest = { ...emptyItem('Pesticide'), generic: 'SAMPLE PRODUCT' };
  assert.match(itemProblem(pest), /most/);
  assert.match(itemProblem({ ...pest, max: '2' }), /days/);
  assert.equal(itemProblem({ ...pest, max: '2', days: '14' }), '');
  assert.deepEqual(itemPayload({ ...pest, max: '2', days: '14', rate: '9', basis: 'Per hectare' }), { generic: 'SAMPLE PRODUCT', category: 'Pesticide', unit: 'bottle', basis: 'Assessment', rate: null, min: null, max: 2, step: 1, rounding: 'Down', days: 14 });
});

test('pesticide is never called fertilizer', () => assert.deepEqual(['Seed', 'Fertilizer', 'Pesticide'].map(programKind), ['Seedlings / Seeds', 'Fertilizer', 'Pesticide']));

test('a batch says why it cannot be given', () => {
  const batch = (extra) => ({ category: 'Pesticide', physical: 5, unusable: 0, recalled: false, expires_on: '2027-06-01', ...extra }), good = { status: 'Verified', fpa_valid_until: '2027-12-31' }, day = '2027-01-10';
  assert.equal(batchState(batch(), good, day), 'Can be given');
  assert.equal(batchState(batch(), { status: 'Pending Verification' }, day), 'Pending Verification');
  assert.equal(batchState(batch(), { ...good, fpa_valid_until: '2027-01-09' }, day), 'FPA registration ended');
  assert.equal(batchState(batch({ expires_on: '2027-01-09' }), good, day), 'Expired');
  assert.equal(batchState(batch({ recalled: true }), good, day), 'Recalled');
  assert.equal(batchState(batch({ unusable: 5 }), good, day), 'In quarantine');
  assert.equal(batchState(batch({ category: 'Seed', expires_on: null }), undefined, day), 'Can be given');
});

test('words for amounts, rates and every status', () => {
  assert.deepEqual([amountText(1, 'bag'), amountText(2, 'bottle'), amountText(5, 'kg')], ['1 bag', '2 bottles', '5 kg']);
  assert.equal(rateText({ basis: 'Per hectare', rate: 2, unit: 'bag', max_qty: 6, assessment_days: null }), '2 bags per hectare, at most 6 bags');
  for (const status of AID_STATUSES) assert.ok(answerTone(line({ status })), status);
});

test('report counts approved plans only, and nothing remains in a finished program', () => {
  const item = { generic: 'UREA', category: 'Fertilizer', unit: 'bag', approved: 10, released: 4, usable: 3 }, program = (status) => ({ status, items: [item] });
  assert.deepEqual(itemTotals([program('Draft'), program('Pending Review'), program('Active'), program('Completed')]), [{ generic: 'UREA', category: 'Fertilizer', unit: 'bag', approved: 20, released: 8, left: 6, available: 3 }]);
  assert.deepEqual(itemTotals([program('Draft')]), []); assert.equal(programLabel('Active'), 'Ongoing'); assert.equal(programLabel('Approved'), 'Approved'); assert.equal(programLabel('Draft', 'Wrong area'), 'Rejected');
  const seed = { ...item, generic: 'RC 222', category: 'Seed' }, spray = { ...item, generic: 'A SPRAY', category: 'Pesticide' }; assert.deepEqual(itemTotals([{ status: 'Active', items: [spray, item, seed] }]).map((row) => row.category), ['Seed', 'Fertilizer', 'Pesticide']);
});

test('A reason in capitals is shown as a normal sentence', () => {
  assert.equal(calm('WAITING FOR STOCK. The approved amount is kept.'), 'Waiting for stock. The approved amount is kept.');
  assert.equal(calm('MAO must verify the area.'), 'MAO must verify the area.');
  assert.equal(calm(''), '');
});
