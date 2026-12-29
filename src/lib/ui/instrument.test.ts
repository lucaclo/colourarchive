import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shareOf } from './instrument';

test('the lit share of an instrument runs 0 to 1 across its range, clamped', () => {
  assert.equal(shareOf(0, 0, 100), 0);
  assert.equal(shareOf(75, 0, 100), 0.75);
  assert.equal(shareOf(50, 2, 98), 0.5);
  assert.equal(shareOf(-60, -60, 80), 0);
  assert.equal(shareOf(200, 0, 100), 1);
  assert.equal(shareOf(5, 5, 5), 0);
});
