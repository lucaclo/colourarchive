import { test } from 'node:test';
import assert from 'node:assert/strict';
import { numbersIn, rollSlots, STAGGER_MS, textOf } from './roll';

test('digits stand right-aligned, each place its digit', () => {
  assert.deepEqual(rollSlots('114', 3).map((s) => s.digit), [1, 1, 4]);
});
test('a shorter number folds its spare places on the left', () => {
  assert.deepEqual(rollSlots('84', 3).map((s) => s.digit), [null, 8, 4]);
});
test('a longer number than the places gets the places it needs', () => {
  assert.deepEqual(rollSlots('120', 2).map((s) => s.digit), [1, 2, 0]);
});
test('the rightmost digit turns first, each next one 40 ms after', () => {
  assert.deepEqual(rollSlots('117', 3).map((s) => s.delay), [2 * STAGGER_MS, STAGGER_MS, 0]);
});
test('the numbers in a line, in order', () => {
  assert.deepEqual(numbersIn('114 of 117'), [114, 117]);
  assert.deepEqual(numbersIn('118 photographs · 8 chapters'), [118, 8]);
  assert.deepEqual(numbersIn('Removed'), []);
});
test('the text a roll says is the plain number', () => {
  assert.equal(textOf([114, ' of ', 117]), '114 of 117');
});
