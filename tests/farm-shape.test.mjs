import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { addCorner, boxAt, insideGeometry, linesCross, moveTo, shapeCenter, shapeHectares, sizeTo } from '../src/data/farmShape.ts';

const near = (a, b, part = 0.01) => assert.ok(Math.abs(a - b) <= b * part, `${a} is not near ${b}`);
const at = [10.53, 125.16];

test('a placed box covers the hectares that were typed', () => {
  for (const hectares of [0.05, 0.8, 1.25, 12, 100]) near(shapeHectares(boxAt(at, hectares)), hectares, 0.02);
});

test('a drawn shape is sized to the hectares and keeps its center and form', () => {
  const drawn = [[10.531, 125.16], [10.532, 125.163], [10.529, 125.164], [10.5285, 125.161], [10.53, 125.1595]];
  const sized = sizeTo(drawn, 2.4);
  near(shapeHectares(sized), 2.4);
  assert.equal(sized.length, drawn.length);
  shapeCenter(sized).forEach((value, i) => assert.ok(Math.abs(value - shapeCenter(drawn)[i]) < 0.00001));
  near(shapeHectares(sizeTo(sized, 0.6)), 0.6);
});

test('a shape is left alone when it already fits, has no area, or no valid hectares are typed', () => {
  const box = boxAt(at, 1);
  assert.equal(sizeTo(box, 1.001), box);
  for (const bad of [0, NaN, undefined, 0.01, 500]) assert.equal(sizeTo(box, bad), box);
  const line = [[10, 125], [10.001, 125.001], [10.002, 125.002]];
  assert.equal(sizeTo(line, 1), line);
  assert.equal(shapeHectares([]), 0);
  assert.equal(shapeHectares(undefined), 0);
});

test('moving a farm keeps its size', () => {
  const moved = moveTo(boxAt(at, 1.5), [10.55, 125.12]);
  near(shapeHectares(moved), 1.5, 0.02);
  shapeCenter(moved).forEach((value, i) => assert.ok(Math.abs(value - [10.55, 125.12][i]) < 0.00001));
});

test('corners tapped out of order are found', () => {
  const [a, b, c, d] = boxAt(at, 1);
  assert.equal(linesCross([a, b, c, d]), false);
  assert.equal(linesCross([a, c, b, d]), true);
  assert.equal(linesCross([a, b, c]), false);
});

test('a point is found in its own barangay only', () => {
  const { features } = JSON.parse(readFileSync(new URL('../src/data/barangay_level_4.json', import.meta.url)));
  assert.equal(features.length, 15);
  const box = { type: 'Polygon', coordinates: [[[125, 10], [126, 10], [126, 11], [125, 11]], [[125.4, 10.4], [125.6, 10.4], [125.6, 10.6], [125.4, 10.6]]] };
  assert.equal(insideGeometry(box, [10.2, 125.2]), true);
  assert.equal(insideGeometry(box, [10.5, 125.5]), false, 'A hole counts as inside');
  for (const feature of features) assert.equal(insideGeometry(feature.geometry, [14.6, 121]), false);
});

test('a new pin goes on the nearest side, and never makes the lines cross', () => {
  const box = boxAt([10.5, 125.1], 1), [topLeft, topRight] = box;
  const above = [Number((topLeft[0] + 0.0001).toFixed(6)), 125.1];
  assert.deepEqual(addCorner(box, above), [topLeft, above, ...box.slice(1)]);
  const left = [10.5, Number((topLeft[1] - 0.0001).toFixed(6))];
  assert.deepEqual(addCorner(box, left), [...box, left], 'The side from the last corner back to the first is skipped');
  assert.equal(linesCross(addCorner(addCorner(box, above), [10.5, 125.1])), false);
  assert.equal(addCorner(box, topRight), box); assert.deepEqual(addCorner([], above), []);
});
