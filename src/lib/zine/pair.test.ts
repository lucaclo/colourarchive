import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pairsFor } from './pair';

const row = (id: string, comp: number, col: number) => ({ id, comp, col });

test('three closest in colour, then one opposite: same shape, other colour', () => {
  const rows = [row('a', 0.9, 0.05), row('b', 0.5, 0.1), row('c', 0.7, 0.2), row('d', 0.3, 0.3), row('rhyme', 0.1, 0.8), row('far', 0.9, 0.9)];
  const p = pairsFor(rows, () => true);
  assert.deepEqual(p.close.map((r) => r.id), ['a', 'b', 'c']);
  assert.equal(p.opposite?.id, 'rhyme');
});

test('photos already in the zine, or outside the book, are never offered', () => {
  const rows = [row('used', 0.1, 0.01), row('a', 0.5, 0.1), row('b', 0.2, 0.9)];
  const p = pairsFor(rows, (id) => id !== 'used');
  assert.deepEqual(p.close.map((r) => r.id), ['a', 'b']);
  assert.equal(p.opposite, null);
});

test('no rhyme close enough in shape: no opposite', () => {
  const rows = [row('a', 0.2, 0.1), row('b', 0.2, 0.1), row('c', 0.2, 0.1), row('x', 0.9, 0.9), row('y', 0.8, 0.95), row('z', 0.7, 0.9)];
  assert.equal(pairsFor(rows, () => true).opposite, null);
});
