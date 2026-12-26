import assert from 'node:assert/strict';
import test from 'node:test';
import { PESTS } from '../src/data/cropGuide.ts';
import { draftProblem, incidentSummary, isActive, nextStatuses, problemKind } from '../src/data/incidents.ts';

const draft = { id: 'x', kind: 'Flood', problem: 'Flood', parcel_id: 'A', incident_date: '2026-12-01', affected_ha: 0.5, water_level_cm: null, crop_stage: '', damage_percent: null, details: '', recommendation: '', photo_path: null };

test('a technician can inspect, and only the admin confirms or closes', () => {
  assert.deepEqual(nextStatuses('Reported', false), ['Inspected']);
  assert.deepEqual(nextStatuses('Inspected', false), []);
  assert.deepEqual(nextStatuses('Inspected', true), ['Confirmed', 'Ruled out']);
  assert.deepEqual(nextStatuses('Confirmed', true), ['Resolved']);
  assert.deepEqual(nextStatuses('Resolved', true), []);
});

test('a report needs a farm, a past date and an area that fits the farm', () => {
  assert.equal(draftProblem(draft, 1, '2026-12-26'), '');
  assert.match(draftProblem({ ...draft, parcel_id: '' }, 1, '2026-12-26'), /farm/);
  assert.match(draftProblem({ ...draft, incident_date: '2026-12-27' }, 1, '2026-12-26'), /future/);
  assert.match(draftProblem({ ...draft, affected_ha: 1.2 }, 1, '2026-12-26'), /larger than the farm/);
  assert.match(draftProblem({ ...draft, affected_ha: 0 }, 1, '2026-12-26'), /affected area/);
  assert.equal(draftProblem({ ...draft, affected_ha: 3 }, 0, '2026-12-26'), '', 'A farm with no recorded area can still be reported');
  assert.match(draftProblem({ ...draft, damage_percent: 101 }, 1, '2026-12-26'), /100/);
  assert.match(draftProblem({ ...draft, water_level_cm: NaN }, 1, '2026-12-26'), /water/);
});

test('unconfirmed reports are never counted as confirmed, and ruled out ones are not counted', () => {
  const row = (kind, status, affected_ha = 0.1) => ({ kind, status, affected_ha, barangay: 'Catmon' });
  assert.deepEqual(incidentSummary([row('Flood', 'Reported'), row('Flood', 'Confirmed', 0.2), row('Pest', 'Resolved', 0.1), row('Disease', 'Ruled out', 9)]),
    [{ barangay: 'Catmon', Flood: 1, Pest: 1, Disease: 0, waiting: 1, confirmedHa: 0.3 }]);
  assert.equal(isActive({ status: 'Resolved' }), false);
});

test('every pest in the crop guide has a list, except lack of nutrients', () => {
  assert.deepEqual(PESTS.filter((pest) => problemKind(pest.id) === 'Disease').map((pest) => pest.id), ['tungro', 'blast', 'sheath-blight', 'bacterial-blight']);
  assert.equal(problemKind('nutrient'), null);
});
