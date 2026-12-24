import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_ASSISTANCE_INTRO, DEFAULT_ASSISTANCE_STEPS, DEFAULT_PRIORITY_NOTE, DEFAULT_ABOUT_TEXT, DEFAULT_ABOUT_TITLE, DEFAULT_GALLERY_TEXT, DEFAULT_GALLERY_TITLE, DEFAULT_VIDEOS_TEXT, DEFAULT_VIDEOS_TITLE, landingPhotos, landingVideos, moveItem, videoSource, landingSteps, publicPrograms, showsSection } from '../src/data/landingContent.ts';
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
  for (const text of [DEFAULT_ASSISTANCE_INTRO, DEFAULT_PRIORITY_NOTE, DEFAULT_ABOUT_TEXT, DEFAULT_ABOUT_TITLE, DEFAULT_GALLERY_TEXT, DEFAULT_GALLERY_TITLE, DEFAULT_VIDEOS_TEXT, DEFAULT_VIDEOS_TITLE, ...DEFAULT_ASSISTANCE_STEPS.flatMap((step) => [step.title, step.body])]) assert.ok(Object.hasOwn(CEBUANO, text), text);
});

test('only secure photo links reach the public page', () => {
  assert.deepEqual(landingPhotos([{ url: 'https://a.test/x.jpg', title: ' Visit ' }, { url: 'http://a.test/x.jpg' }, { url: 'javascript:alert(1)' }, { url: 'https://user:pass@a.test/x.jpg' }, null, 'x']).map((photo) => [photo.id, photo.title]), [['photo-0', 'Visit']]);
  assert.equal(landingPhotos(Array.from({ length: 20 }, () => ({ url: 'https://a.test/x.jpg' }))).length, 12);
  assert.deepEqual(landingPhotos(undefined), []);
});

test('video links accept YouTube and Facebook only', () => {
  const id = 'abcdefghi_1';
  for (const url of ['https://www.youtube.com/watch?v=' + id + '&t=4', 'https://youtu.be/' + id + '?si=x', 'https://youtube.com/shorts/' + id, 'https://m.youtube.com/live/' + id]) assert.deepEqual(videoSource(url), { kind: 'youtube', id }, url);
  assert.equal(videoSource('https://www.facebook.com/office/videos/123').kind, 'facebook');
  for (const url of ['https://youtube.com/@channel', 'https://youtube.com.evil.test/watch?v=' + id, 'https://www.facebook.com/', 'http://youtu.be/' + id, '', null, 'https://youtu.be/"onload="']) assert.equal(videoSource(url), null, String(url));
  assert.equal(landingVideos([{ url: 'https://youtu.be/' + id, title: 'A' }, { url: 'https://other.test/' }]).length, 1);
});

test('items move one place and stop at the ends', () => {
  assert.deepEqual(moveItem(['a', 'b', 'c'], 1, -1), ['b', 'a', 'c']);
  assert.deepEqual(moveItem(['a', 'b'], 1, 1), ['a', 'b']);
});
