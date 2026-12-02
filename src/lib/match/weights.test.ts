import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { clampRefWeight, REF_WEIGHT_MAX, REF_WEIGHT_MIN } from './weights';

describe('clampRefWeight (#121)', () => {
  it('keeps a weight inside the stated range as it is', () => {
    assert.equal(clampRefWeight(0.1), 0.1);
    assert.equal(clampRefWeight(2.5), 2.5);
    assert.equal(clampRefWeight(10), 10);
  });

  it('brings a weight outside the range to the nearest end', () => {
    assert.equal(clampRefWeight(500), REF_WEIGHT_MAX);
    assert.equal(clampRefWeight(0.01), REF_WEIGHT_MIN);
  });

  it('counts anything that is not a positive number as 1', () => {
    for (const bad of [0, -3, Number.NaN, Number.POSITIVE_INFINITY, undefined, null, 'abc']) {
      assert.equal(clampRefWeight(bad), 1, String(bad));
    }
  });

  it('reads a numeric string, as a form field gives it', () => {
    assert.equal(clampRefWeight('4'), 4);
    assert.equal(clampRefWeight('500'), REF_WEIGHT_MAX);
  });
});
