import test from 'node:test';
import assert from 'node:assert/strict';
import { blockOrder, changedOnly, LANDING_BLOCKS, popularRice } from '../src/data/landingContent.ts';
import { noticeProblem, noticeState } from '../src/data/announcements.ts';
import { DEFAULT_LEGAL_DECREES, publicDecrees } from '../src/data/legalDecrees.ts';

test('the page order survives missing, repeated and unknown parts', () => {
  assert.deepEqual(blockOrder(undefined), [...LANDING_BLOCKS]);
  assert.deepEqual(blockOrder(['laws', 'laws', 'bad', 3]).toSorted(), [...LANDING_BLOCKS].toSorted());
  const moved = ['laws', ...LANDING_BLOCKS.filter((id) => id !== 'laws')];
  assert.deepEqual(blockOrder(moved), moved);
  assert.deepEqual(blockOrder(moved.filter((id) => id !== 'gallery')), moved);
});

test('the variety list ignores broken counts', () => {
  assert.deepEqual(popularRice(null), { farmers: 0, varieties: [] });
  assert.deepEqual(popularRice({ farmers: 1, varieties: [null, { name: ' ', farmers: 2 }, { name: 'B', farmers: 0 }, { name: 'NSIC Rc 222', farmers: 4, received: 'x', yield: null }] }),
    { farmers: 4, varieties: [{ name: 'NSIC Rc 222', farmers: 4, received: 0, yield: null }] });
});

test('only real changes are published', () => {
  assert.deepEqual(changedOnly({ a: 1, b: [1], c: '' }, { a: 1, b: [2], c: '' }), { b: [2] });
});

test('an incomplete update is explained before it is published', () => {
  const post = { id: '1', title: 'Seed day', body: '', date: '2026-12-10', kind: 'General' };
  assert.equal(noticeProblem([post]), '');
  assert.match(noticeProblem([{ ...post, title: ' ' }]), /no title/);
  assert.match(noticeProblem([{ ...post, date: '' }]), /first day/);
  assert.match(noticeProblem([{ ...post, until: '2026-12-09' }]), /last day/);
  assert.deepEqual(['2026-12-09', '2026-12-10'].map((day) => noticeState(post, day)), ['Starts 2026-12-10', 'Shown now']);
  assert.equal(noticeState({ ...post, until: '2026-12-11' }, '2026-12-12'), 'Ended 2026-12-11');
});

test('the public reads the office laws, never the archive', () => {
  assert.equal(publicDecrees(null), DEFAULT_LEGAL_DECREES);
  assert.deepEqual(publicDecrees([]), []);
  assert.deepEqual(publicDecrees([null, { title: 'A', category: 'Resolutions' }, { title: 'B', category: 'Archive' }, { title: ' ' }]).map((law) => [law.title, law.text]), [['A', '']]);
});
