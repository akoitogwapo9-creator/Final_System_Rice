import assert from 'node:assert/strict';
import test from 'node:test';
import { cropStyle, drag, filled, isCropped, looksBlurry, photoView, ratioOf, shapeOf } from '../src/data/photoView.ts';
import { landingBoard, landingPhotos, landingVideos } from '../src/data/landingContent.ts';
import { carryLanding, differentParts, publishedLanding } from '../src/data/publicLanding.ts';

const url = 'https://a.test/x.jpg';

test('only known framing choices in range are kept', () => {
  assert.deepEqual(photoView({ size: 'large', shape: 'square', x: 20, y: 130, zoom: 9 }), { size: 'large', shape: 'square', x: 20, y: 100, zoom: 4 });
  assert.deepEqual(photoView({ size: 'medium', x: 50, y: 50, zoom: 1 }), {});
  assert.deepEqual(photoView({ size: 'huge', shape: 'url(x)', x: '1;color:red', zoom: NaN }), {});
  for (const empty of [null, undefined, 'x', []]) assert.deepEqual(photoView(empty), {});
});

test('photos saved before cropping existed look the same', () => {
  const [photo] = landingPhotos([{ url }]);
  assert.equal(ratioOf(shapeOf(photo)), 4 / 3);
  assert.equal(isCropped(photo), false);
  assert.deepEqual(cropStyle(photo), { objectPosition: '50% 50%', transformOrigin: '50% 50%', transform: undefined });
  assert.equal(shapeOf({ size: 'full' }), 'banner');
  assert.equal(isCropped({ shape: 'square' }), true);
  assert.equal(isCropped({ shape: 'whole' }), false);
});

test('dragging follows the pointer and stops at the edges', () => {
  const photo = { width: 2000, height: 1000 }, frame = { width: 400, height: 400 };
  assert.deepEqual(filled(photo, frame), { width: 800, height: 400 });
  assert.deepEqual(drag({}, { x: 100, y: 50 }, photo, frame), { x: 25, y: 50 });
  assert.equal(drag({}, { x: 5000, y: 0 }, photo, frame).x, 0);
  assert.equal(drag({}, { x: -5000, y: 0 }, photo, frame).x, 100);
  assert.equal(drag({ zoom: 2 }, { x: 0, y: -400 }, photo, frame).y, 100);
});

test('a small photo is flagged at a large size', () => {
  const small = { width: 275, height: 183 };
  assert.equal(looksBlurry({}, small, 4 / 3), true);
  assert.equal(looksBlurry({ size: 'small' }, small, 4 / 3), false);
  assert.equal(looksBlurry({}, { width: 1600, height: 1200 }, 4 / 3), false);
  assert.equal(looksBlurry({ zoom: 4 }, { width: 1200, height: 900 }, 4 / 3), true);
});

test('totals pictures are checked and limited', () => {
  assert.deepEqual(landingBoard(undefined), { title: '', photos: [], size: 'medium', shape: 'wide' });
  const board = landingBoard({ title: ' Our fields ', size: 'full', shape: 'whole', photos: [...Array(9).fill({ url, x: 10 }), { url: 'javascript:alert(1)' }] });
  assert.deepEqual([board.title, board.size, board.shape, board.photos.length, board.photos[0].x], ['Our fields', 'full', 'wide', 6, 10]);
  assert.equal(landingVideos([{ url: 'https://youtu.be/abcdefghi_1', size: 'large' }])[0].size, 'large');
});

test('pictures and crops reach visitors although the database names its own fields', () => {
  const defaults = { heroHeadline: 'Start', footerHoursTitle: 'HOURS' };
  const config = { ...defaults, board: { title: 'Fields', photos: [{ id: 'a', url }] }, aboutView: { zoom: 2 }, heroView: { x: 10 }, gallery: [{ id: 'g', url, size: 'large' }] };
  const database = (saved) => ({ version: 4, landing: Object.fromEntries(['heroHeadline', 'footerHoursTitle', 'gallery'].flatMap((key) => key in saved ? [[key, saved[key]]] : [])) });
  assert.deepEqual(differentParts(config, database(config), defaults), ['headline', 'board', 'about']);
  const saved = { ...config, ...carryLanding(config, false) };
  assert.deepEqual(differentParts(saved, database(saved), defaults), []);
  assert.equal(publishedLanding(database(saved)).board.title, 'Fields');
  assert.ok(!('gallery' in saved.footerHoursTitle.landing));
  // A stale carried copy never wins over a field the database does send.
  assert.equal(publishedLanding({ version: 5, landing: { ...saved, board: { title: 'Direct' } } }).board.title, 'Direct');
});
