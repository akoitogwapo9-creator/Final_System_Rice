import test from 'node:test';
import assert from 'node:assert/strict';
import { filterReports, reportCells, reportTotals } from '../src/data/fieldReports.ts';
import { harvestAdvice, harvestMonths } from '../src/data/harvestAdvice.ts';
import { farmsGeoJson, layerValues } from '../src/data/mapLayers.ts';
import { cardCode, cardLink } from '../src/data/farmerCard.ts';
import qrcode from 'qrcode-generator';
import jsQR from 'jsqr';
import { aidRules } from '../src/data/aidRules.ts';
import { stockAlerts } from '../src/data/stockAlerts.ts';

const days = (rain = {}, wind = {}) => Array.from({ length: 7 }, (_, i) => ({ date: `2027-01-0${i + 1}`, rain: rain[i] || 0, heat: 30, wind: wind[i] || 5 }));
const report = (over = {}) => ({ id: '1', kind: 'Flood', parcel_id: 'A', farmer_name: 'Sample One', barangay: 'Catmon', topic: 'Sea water', happened_on: '2027-01-02', severity: 'High', area_ha: 0.5, stage: 'Flowering', amount: 1000, notes: 'Knee deep', has_photo: false, status: 'New', assigned_to: '', source: 'Farmer', created_name: 'Sample One', created_at: '', ...over });

test('rain never leads to advice to cut unripe rice', () => {
  for (let left = 6; left <= 60; left++) { const advice = harvestAdvice(left, days({ 1: 80 })); assert.equal(advice.level, 'Watch'); assert.match(advice.text, /do not harvest/); }
  const ripe = harvestAdvice(2, days({ 3: 40 }));
  assert.equal(ripe.level, 'High'); assert.match(ripe.text, /before Jan 4/); assert.match(ripe.text, /still green, do not harvest yet/);
  assert.match(harvestAdvice(0, days({ 0: 40 })).text, /next dry day/); assert.match(harvestAdvice(1, days({}, { 2: 60 })).text, /^Strong wind/);
  assert.equal(harvestAdvice(2, days()).level, 'Low'); assert.equal(harvestAdvice(2, []).text, 'No forecast is available.');
});
test('the Cebuano advice has the same level and never says to cut unripe rice', () => {
  for (const left of [0, 3, 6, 40]) for (const rain of [{}, { 0: 50 }, { 3: 50 }]) { const [en, ceb] = ['EN', 'CEB'].map((language) => harvestAdvice(left, days(rain), language)); assert.equal(ceb.level, en.level); assert.notEqual(ceb.text, en.text); assert.equal(/ayaw aniha tungod/.test(ceb.text), /do not harvest because/.test(en.text)); }
});
test('the scanner reads the printed code, and it holds only the link', () => {
  const link = cardLink('ABCDE23456', 'https://final-system-rice.vercel.app'), qr = qrcode(0, 'M'); qr.addData(link); qr.make();
  const count = qr.getModuleCount(), cell = 6, size = (count + 8) * cell, pixels = new Uint8ClampedArray(size * size * 4).fill(255);
  for (let y = 0; y < count * cell; y++) for (let x = 0; x < count * cell; x++) if (qr.isDark(Math.floor(y / cell), Math.floor(x / cell))) { const at = ((y + 4 * cell) * size + x + 4 * cell) * 4; pixels[at] = pixels[at + 1] = pixels[at + 2] = 0; }
  assert.equal(jsQR.default ? jsQR.default(pixels, size, size).data : jsQR(pixels, size, size).data, link);
});
test('harvests are counted by month and rows without a date are skipped', () => {
  assert.deepEqual(harvestMonths([{ date: '2027-02-03', barangay: 'B', area: 0.1 }, { date: '2027-02-20', barangay: 'A', area: 0.2 }, { date: 'N/A', barangay: 'C', area: 9 }]), [{ month: '2027-02', farms: 2, area: 0.3, places: ['A', 'B'] }]);
});
test('reports are filtered together and rejected reports are not damage', () => {
  const rows = [report(), report({ id: '2', status: 'Confirmed' }), report({ id: '3', status: 'Not confirmed', barangay: 'Tubod' })], all = { kind: '', status: '', barangay: '', from: '', to: '', query: '' };
  assert.equal(filterReports(rows, { ...all, status: 'open' }).length, 1); assert.equal(filterReports(rows, { ...all, from: '2027-01-03' }).length, 0); assert.equal(filterReports(rows, { ...all, query: 'catmon deep' }).length, 2);
  assert.deepEqual(reportTotals(rows), [['Catmon', 2, 1, 0.5], ['Tubod', 1, 0, 0]]); assert.ok(reportCells(rows[0]).includes('1000 pesos'));
});
test('map layers keep missing information apart from good results', () => {
  const farm = (tagNumber, more = {}) => ({ tagNumber, raiserName: tagNumber, barangay: 'Catmon', breed: 'NSIC Rc 222', farmerGroupId: tagNumber, seasonalRecords: [], ...more });
  const farms = [farm('A', { plantingDate: '2026-09-15' }), farm('B', { parcelVerificationStatus: 'Verified by MAO' })], data = { releases: [{ entry_type: 'Release', parcel_id: 'A', category: 'Seed' }], reports: [report({ status: 'Confirmed' })], days: [] }, now = new Date('2026-12-20T02:00:00Z');
  const label = (layer, tag) => layerValues(layer, farms, data, now).get(tag).label;
  assert.equal(label('seed', 'A'), 'Received'); assert.equal(label('fertilizer', 'A'), 'Not yet received'); assert.equal(label('flood', 'A'), 'Confirmed'); assert.equal(label('pest', 'A'), 'No report');
  assert.equal(label('verified', 'B'), 'Farm verified'); assert.equal(label('verified', 'A'), 'Waiting for the MAO'); assert.equal(label('harvest', 'B'), 'No planting date'); assert.equal(label('weather', 'A'), 'No forecast');
});
test('GeoJSON closes the shape, puts longitude first and has no contact details', () => {
  const out = farmsGeoJson([{ tagNumber: 'A', raiserName: 'S', barangay: 'C', boundaryCoords: [[10, 125], [10, 126], [11, 126]], ownerContact: '09170000000', birthday: '1970-01-01' }, { tagNumber: 'B', raiserName: 'T', barangay: 'C', lat: 10.5, lng: 125.1 }, { tagNumber: 'C' }]);
  assert.deepEqual(out.features[0].geometry.coordinates[0], [[125, 10], [126, 10], [126, 11], [125, 10]]); assert.equal(out.features[1].geometry.type, 'Point'); assert.equal(out.features.length, 2);
  assert.doesNotMatch(JSON.stringify(out), /0917|1970/);
});
test('a card number is read from the QR link or from typing', () => {
  assert.equal(cardCode(cardLink('ABCDE23456', 'https://example.test')), 'ABCDE23456'); assert.equal(cardCode(' abcde-23456 '), 'ABCDE23456');
  for (const wrong of ['', 'https://other.test/', 'ABCDE2345', 'ABCDE2345O1']) assert.equal(cardCode(wrong), '');
});
test('the approval rule is off unless it was turned on', () => { assert.equal(aidRules({}).needApproval, false); assert.equal(aidRules({ needApproval: true }).needApproval, true); assert.equal(aidRules({ needApproval: 'yes' }).needApproval, false); });
test('stock alerts use the level that was set, and warn about old batches', () => {
  const item = (over = {}) => ({ item: 'UREA', category: 'Fertilizer', unit: 'bag', quantity: 10, ...over }), log = [{ entry_type: 'Restock', item: 'UREA', category: 'Fertilizer', unit: 'bag', quantity: 40, batch_no: 'B1', expires_on: '2027-01-20' }];
  assert.equal(stockAlerts(item(), log, '2026-12-26').state, ''); assert.equal(stockAlerts(item({ low_at: 12 }), log, '2026-12-26').state, 'Running low'); assert.equal(stockAlerts(item({ quantity: 8 }), log, '2026-12-26').state, 'Running low');
  assert.equal(stockAlerts(item({ quantity: 8, low_at: 5 }), log, '2026-12-26').state, ''); assert.equal(stockAlerts(item({ quantity: 0 }), log, '2026-12-26').state, 'None left'); assert.equal(stockAlerts(item({ quantity: 0 }), log, '2026-12-26').expiring, undefined);
  assert.match(stockAlerts(item(), log, '2026-12-26').expiring, /Batch B1 expires on Jan 20, 2027/); assert.match(stockAlerts(item(), log, '2027-02-01').expiring, /expired/); assert.equal(stockAlerts(item(), log, '2026-10-01').expiring, undefined);
});
