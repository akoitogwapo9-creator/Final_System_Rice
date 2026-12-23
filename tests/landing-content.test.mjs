import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_ASSISTANCE_INTRO, DEFAULT_ASSISTANCE_STEPS, DEFAULT_PRIORITY_NOTE, landingSteps, publicPrograms, showsSection } from '../src/data/landingContent.ts';
import { CEBUANO } from '../src/locales/landing.ts';

test('sections stay visible until the office hides them', () => {
  assert.equal(showsSection(undefined, 'weather'), true);
  assert.equal(showsSection({ weather: false }, 'weather'), false);
  assert.equal(showsSection({ weather: false }, 'advice'), true);
});

test('incomplete steps are dropped and an empty list uses the defaults', () => {
  assert.deepEqual(landingSteps([{ title: ' Go ', body: 'Now' }, { title: '' }, null]), [{ title: 'Go', body: 'Now' }]);
  assert.equal(landingSteps([]), DEFAULT_ASSISTANCE_STEPS);
  assert.equal(landingSteps('x'), DEFAULT_ASSISTANCE_STEPS);
});

test('only open and coming programs are public, open ones first', () => {
  const row = (title, status, date) => ({ title, status, date });
  assert.deepEqual(publicPrograms([row('Later', 'Upcoming', '2027-01-01'), row('Done', 'Completed', '2026-01-01'), row('', 'Active'), row('Now', 'Active', 'soon'), null]).map((p) => [p.title, p.date, p.barangay]),
    [['Now', '', 'All Barangays'], ['Later', '2027-01-01', 'All Barangays']]);
  assert.deepEqual(publicPrograms(null), []);
});

test('default landing text has a Cebuano translation', () => {
  for (const text of [DEFAULT_ASSISTANCE_INTRO, DEFAULT_PRIORITY_NOTE, ...DEFAULT_ASSISTANCE_STEPS.flatMap((step) => [step.title, step.body])]) assert.ok(Object.hasOwn(CEBUANO, text), text);
});
