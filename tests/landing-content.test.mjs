import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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

test('videos from known sites and files play on the page', () => {
  const id = 'abcdefghi_1', csp = readFileSync('vercel.json', 'utf8').match(/frame-src ([^;]+)/)[1].split(' ');
  for (const url of ['https://www.youtube.com/watch?v=' + id + '&t=4', 'https://youtu.be/' + id + '?si=x', 'https://m.youtube.com/live/' + id]) assert.deepEqual(videoSource(url), { kind: 'youtube', id, tall: false }, url);
  assert.equal(videoSource('https://youtube.com/shorts/' + id).tall, true);
  const reel = videoSource('https://www.facebook.com/reel/1234567890123456/?mibextid=x');
  assert.deepEqual(reel, { kind: 'frame', tall: true, src: 'https://www.facebook.com/plugins/video.php?show_text=false&href=https%3A%2F%2Fwww.facebook.com%2Freel%2F1234567890123456%2F' });
  for (const url of ['https://www.facebook.com/office/videos/123', 'https://m.facebook.com/watch/?v=123', 'https://www.tiktok.com/@office/video/7300000000000000000', 'https://www.instagram.com/reel/Cabc_1/', 'https://vimeo.com/123456/ab12', 'https://www.dailymotion.com/video/x8abc', 'https://drive.google.com/file/d/1AbC_d-e/view?usp=sharing']) {
    const source = videoSource(url);
    assert.equal(source.kind, 'frame', url);
    assert.ok(csp.includes(new URL(source.src).origin), 'The site blocks this player: ' + url);
  }
  assert.equal(videoSource('https://a.test/clip.MP4?x=1').kind, 'file');
});

test('hidden photos and videos stay off the public page', () => {
  const url = 'https://a.test/x.jpg', film = 'https://youtu.be/abcdefghi_1';
  assert.deepEqual(landingPhotos([{ url, title: 'A', hidden: true }, { url, title: 'B' }, { url, title: 'C', hidden: false }]).map((item) => item.title), ['B', 'C']);
  assert.deepEqual(landingVideos([{ url: film, title: 'A', hidden: true }, { url: film, title: 'B' }]).map((item) => item.title), ['B']);
});

test('other secure links open in a new tab, and unsafe ones are refused', () => {
  for (const url of ['https://www.facebook.com/share/v/abc/', 'https://youtube.com.evil.test/watch?v=abcdefghi_1', 'https://vt.tiktok.com/abc/', 'https://youtu.be/"onload="']) assert.equal(videoSource(url).kind, 'link', url);
  for (const url of ['http://youtu.be/abcdefghi_1', 'javascript:alert(1)', 'data:image/jpeg;base64,AAAA', '', null]) assert.equal(videoSource(url), null, String(url));
  assert.equal(landingVideos([{ url: 'https://youtu.be/abcdefghi_1', title: 'A' }, { url: 'http://other.test/' }]).length, 1);
});

test('items move one place and stop at the ends', () => {
  assert.deepEqual(moveItem(['a', 'b', 'c'], 1, -1), ['b', 'a', 'c']);
  assert.deepEqual(moveItem(['a', 'b'], 1, 1), ['a', 'b']);
});
