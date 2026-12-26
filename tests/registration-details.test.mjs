import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gpsAccuracyText, gpsProblems } from '../src/data/gpsCheck.ts';
import { readOutlook, weatherFlags, windFrom } from '../src/data/outlook.ts';
import { skyNote } from '../src/data/harvestAdvice.ts';
import { isDisease, isPest, reportCells, REPORT_HEADS } from '../src/data/fieldReports.ts';
import { layerValues, MAP_LAYERS } from '../src/data/mapLayers.ts';
import { rankBeneficiaries } from '../src/data/aidPriority.ts';
import { checkFarms, guessMapping } from '../src/data/importRecords.ts';
import { recordColumns } from '../src/data/recordColumns.ts';

const square = [[10.52, 125.16], [10.52, 125.161], [10.521, 125.161], [10.521, 125.16]], farm = (more = {}) => ({ lat: 10.5205, lng: 125.1605, boundaryCoords: square, barangay: 'Catmon', gpsAccuracyMeters: 5, ...more }), here = () => 'Catmon';
test('a location is flagged only for a real reason', () => {
  assert.deepEqual(gpsProblems(farm(), here), []);
  assert.deepEqual(gpsProblems(farm({ gpsAccuracyMeters: undefined }), here), [], 'unknown accuracy is not an error');
  assert.match(gpsProblems(farm({ gpsAccuracyMeters: 85 }), here)[0], /off by 85 m/);
  assert.match(gpsProblems(farm({ lat: 10.53 }), here)[0], /outside the drawn/);
  assert.deepEqual(gpsProblems(farm({ lat: 10.5199 }), here), [], 'about 11 m outside is within GPS error');
  assert.match(gpsProblems(farm(), () => null)[0], /outside Silago/); assert.match(gpsProblems(farm(), () => 'Tubod')[0], /in Tubod.*says Catmon/);
  for (const empty of [{ lat: 0, lng: 0 }, { lat: 10.5312, lng: 125.1643 }, { lat: undefined }]) assert.match(gpsProblems(farm(empty), here)[0], /No farm location/);
});
test('accuracy that nobody measured is never shown as a number', () => {
  for (const value of [undefined, null]) assert.equal(gpsAccuracyText({ gpsAccuracyMeters: value }), 'Not known'); assert.equal(gpsAccuracyText({ gpsAccuracyMeters: 4.6 }), 'Within 5 m');
  assert.doesNotMatch(readFileSync('src/utils/supabaseClient.ts', 'utf8'), /\|\| 3\.5/);
});
test('wind direction and thunder come from the service or stay empty', () => {
  assert.deepEqual([0, 44, 90, 200, 315, 359, null, undefined].map(windFrom), ['North', 'Northeast', 'East', 'South', 'Northwest', 'North', undefined, undefined]);
  const d = { time: Array.from({ length: 7 }, (_, i) => '2026-12-' + (20 + i)), precipitation_sum: Array(7).fill(1), temperature_2m_max: Array(7).fill(30), wind_speed_10m_max: [5, 18, 5, 5, 5, 5, 5] };
  const plain = readOutlook(d, '2026-12-20'); assert.equal(plain[0].from, undefined); assert.equal(plain[0].thunder, undefined); assert.equal(skyNote(plain), '');
  const full = readOutlook({ ...d, wind_direction_10m_dominant: Array(7).fill(45), weather_code: [3, 95, 80, 96, 99, null, 0] }, '2026-12-20');
  assert.deepEqual(full.map((day) => day.thunder), [false, true, false, true, true, undefined, false]); assert.match(weatherFlags(full[1]), /Thunderstorm/); assert.equal(weatherFlags(full[0]), '');
  assert.equal(skyNote(full), 'Strongest wind: 18 km/h from the northeast on Dec 21. Thunderstorm possible on Dec 21, Dec 23, Dec 24. Stay off open fields.');
});
test('pests and diseases have their own map, and an unknown one is on both', () => {
  const report = (topic, parcel_id) => ({ kind: 'Pest or disease', topic, parcel_id, status: 'Confirmed' }), reports = [report('Rats', 'A'), report('Rice blast', 'B'), report('Other or not sure', 'C'), { ...report('Sea water', 'D'), kind: 'Flood' }];
  assert.deepEqual(reports.map(isPest), [true, false, true, false]); assert.deepEqual(reports.map(isDisease), [false, true, true, false]);
  const farms = ['A', 'B', 'C', 'D'].map((tagNumber) => ({ tagNumber, raiserName: tagNumber, barangay: 'Catmon' })), labels = (layer) => [...layerValues(layer, farms, { releases: [], reports, days: [] }).values()].map((value) => value.label);
  assert.deepEqual(labels('pest'), ['Confirmed', 'No report', 'Confirmed', 'No report']); assert.deepEqual(labels('disease'), ['No report', 'Confirmed', 'Confirmed', 'No report']); assert.ok(MAP_LAYERS.disease);
});
test('water depth has its own column and stays blank when not measured', () => {
  const at = REPORT_HEADS.indexOf('Water depth (cm)'), row = { kind: 'Flood', area_ha: 1, amount: null }; assert.equal(reportCells({ ...row, water_depth_cm: 0 })[at], 0); assert.equal(reportCells(row)[at], ''); assert.equal(reportCells(row).length, REPORT_HEADS.length);
});
test('a rejected registration is never eligible, even when a program skips the MAO check', () => {
  const person = (n, status) => ({ tagNumber: 'T' + n, farmerGroupId: 'F' + n, raiserName: 'Farmer ' + n, barangay: 'Catmon', areaHa: 1, farmerVerificationStatus: status });
  const rows = rankBeneficiaries({ parcels: [person(1, 'Rejected'), person(2, 'Pending Verification')], program: { id: 'P', category: 'Fertilizer', targetBarangay: 'All Barangays', rules: { needVerified: false } }, aid: [], now: new Date('2026-12-27T04:00:00Z') });
  const at = (key) => rows.find((row) => row.key === key); assert.equal(at('F1').status, 'Not eligible'); assert.match(at('F1').hold, /rejected/); assert.equal(at('F2').status, 'Waiting');
});
test('sex and email are read from a file, tenure is not mixed with sex, and wrong values are left blank', () => {
  let id = 0; const headers = ['RSBSA No.', 'Family Name', 'Given Name', 'Birthday', 'Barangay', 'Area (ha)', 'Sex', 'Email Address', 'Tenure'];
  const rows = checkFarms([['', 'CRUZ', 'ANA', '1970-01-02', 'Catmon', '1', 'Babae', 'ana@example.test', 'Tenant'], ['', 'REYES', 'BEN', '1971-01-02', 'Catmon', '1', 'zzz', 'nope', 'Owner']], guessMapping(headers, 'farms'), { parcels: [], now: new Date('2026-12-23T04:00:00Z'), newId: () => 'ID' + ++id, extra: [], headers });
  assert.deepEqual([rows[0].parcel.farmerSex, rows[0].parcel.farmerEmail, rows[0].parcel.tenure], ['Female', 'ana@example.test', 'Tenant']);
  assert.deepEqual([rows[1].parcel.farmerSex, rows[1].parcel.farmerEmail], [undefined, undefined]); assert.equal(rows[1].notes.filter((note) => /left blank/.test(note)).length, 2);
});
