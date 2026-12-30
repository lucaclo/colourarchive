import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spreadAcross } from './fill';

const list = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`);

test('a long list is spread across every page in its order, as Fill from book spreads the book', () => {
  assert.deepEqual(spreadAcross(list(12), 8), ['p1', 'p2', 'p4', 'p5', 'p7', 'p8', 'p10', 'p11']);
  assert.deepEqual(spreadAcross(list(8), 8), list(8));
  assert.equal(spreadAcross(list(36), 16).length, 16);
});

test('a short list fills the first pages, each photo once', () => {
  assert.deepEqual(spreadAcross(list(3), 8), ['p1', 'p2', 'p3', undefined, undefined, undefined, undefined, undefined]);
  assert.deepEqual(spreadAcross([], 8), Array(8).fill(undefined));
});
