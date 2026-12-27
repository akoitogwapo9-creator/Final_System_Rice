import assert from 'node:assert/strict';
import test from 'node:test';
import { carryLanding, differentParts, oldDatabase, publishedLanding, publicDecreeRows, publicProgramRows } from '../src/data/publicLanding.ts';
import { landingPhotos, landingVideos, photoUrl } from '../src/data/landingContent.ts';

const defaults = { heroHeadline: 'Start', footerHoursTitle: 'HOURS', mandateCards: [{ id: '1', tag: '', title: 'Card', description: '' }] };
const photo = 'data:image/jpeg;base64,/9j/4AAQ';
const edited = { ...defaults, heroHeadline: 'New', mandateCards: [], sections: { weather: false }, gallery: [{ id: 'a', url: photo, title: 'Visit', text: '', tag: '' }], secret: 'x' };
// The first database function passes only these.
const old = (config) => ({ landing: Object.fromEntries(['heroHeadline', 'footerHoursTitle'].map((key) => [key, config[key]])) });

test('an old database hides edits until they are carried', () => {
  assert.deepEqual(differentParts(edited, old(edited), defaults), ['about', 'gallery', 'layout']);
  const saved = { ...edited, ...carryLanding(edited) };
  assert.deepEqual(differentParts(saved, old(saved), defaults), []);
  assert.equal(publishedLanding(old(saved)).gallery[0].url, photo);
  assert.ok(!JSON.stringify(old(saved)).includes('secret'));
});

test('a new database uses its own fields, not old carried ones', () => {
  const saved = { ...edited, ...carryLanding(edited), gallery: [] }, data = { version: 4, landing: saved };
  assert.equal(oldDatabase(data), false);
  assert.deepEqual(publishedLanding(data).gallery, []);
  assert.deepEqual(differentParts(saved, data, defaults), []);
});

test('missing answers and plain text are safe', () => {
  assert.deepEqual(publishedLanding(null), {});
  assert.equal(publishedLanding(old(defaults)).footerHoursTitle, 'HOURS');
  assert.deepEqual(differentParts(defaults, { landing: null }, defaults), []);
});

test('only small JPEG pictures and secure links are photos', () => {
  assert.equal(photoUrl(photo), photo);
  for (const bad of ['data:image/svg+xml;base64,AAAA', 'data:text/html;base64,AAAA', photo + '" onerror="x', 'data:image/jpeg;base64,' + 'A'.repeat(300000), 'http://a.test/x.jpg']) assert.equal(photoUrl(bad), '');
  assert.equal(landingPhotos([{ url: photo }]).length, 1);
  assert.equal(landingVideos([{ url: photo }]).length, 0);
});

test('visitors get only the programs and laws that the office shows', () => {
  const program = { id: 'P1', title: 'Sample seed', itemDescription: 'Rc 222', defaultQuantity: '1 bag', status: 'Active', showPublic: true, rules: { needApproval: true }, notes: 'Office only' };
  const shown = publicProgramRows([program, { ...program, showPublic: false }, { ...program, status: 'Completed' }, { ...program, showPublic: 'true' }, null]);
  assert.equal(shown.length, 1); assert.deepEqual([shown[0].title, shown[0].item, shown[0].venue], ['Sample seed', 'Rc 222', null]);
  assert.ok(!/Office only|needApproval|P1/.test(JSON.stringify(shown)));
  assert.equal(publicDecreeRows(undefined), undefined);
  assert.deepEqual(publicDecreeRows([{ id: 'a', title: 'Law', category: 'Archive' }, { id: 'b', title: 'Law two', category: 'Ordinance', draft: 'x' }]).map((law) => [law.id, 'draft' in law]), [['b', false]]);
});
