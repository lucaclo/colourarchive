import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EDGE, edgeSizes } from './edges';

test('a row that fits has no fade at all', () => {
  assert.deepEqual(edgeSizes(0, 300, 300), { l: 0, r: 0, over: false });
});
test('at the start: sharp on the left, faded on the right', () => {
  assert.deepEqual(edgeSizes(0, 900, 300), { l: 0, r: EDGE, over: true });
});
test('at the end: faded on the left, sharp on the right', () => {
  assert.deepEqual(edgeSizes(600, 900, 300), { l: EDGE, r: 0, over: true });
});
test('the fade grows in over the first 36 px', () => {
  assert.equal(edgeSizes(10, 900, 300).l, 10);
  assert.equal(edgeSizes(590, 900, 300).r, 10);
});
test('a rubber band past either end stays sharp there', () => {
  assert.equal(edgeSizes(-20, 900, 300).l, 0);
  assert.equal(edgeSizes(640, 900, 300).r, 0);
});
