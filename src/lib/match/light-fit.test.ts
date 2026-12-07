import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KEY_LIMIT, lightDistance, lightFit, nearestLight, toneOf } from './light-fit';
import type { PhotoAnalysis } from './types';

type Regions = Pick<PhotoAnalysis, 'regions'>;

// A region whose luminance percentiles run evenly from lo to hi.
const at = (lo: number, hi: number) => ({
  regions: { global: { percentiles: Array.from({ length: 21 }, (_, i) => lo + ((hi - lo) * i) / 20) } },
}) as unknown as Regions;
const none = { regions: {} } as Regions;

test('tone: the median is the key, 5th to 95th percentile is the spread', () => {
  const t = toneOf(at(0, 1))!;
  assert.equal(t.key, 0.5);
  assert.ok(Math.abs(t.spread - 0.9) < 1e-9);
});

test('no percentiles, no answer', () => {
  assert.equal(toneOf(none), null);
  assert.equal(lightFit(none, at(0, 1)), null);
});

test('the same light is close', () => {
  const f = lightFit(at(0.1, 0.9), at(0.12, 0.92))!;
  assert.equal(f.close, true);
  assert.equal(f.word, 'Close light');
  assert.deepEqual(f.how, []);
});

test('a much brighter reference is different light, and says which way', () => {
  const f = lightFit(at(0.5, 0.95), at(0.05, 0.5))!;
  assert.equal(f.close, false);
  assert.equal(f.word, 'Different light');
  assert.deepEqual(f.how, ['brighter']);
});

test('a flat photo against a hard reference: harder', () => {
  const f = lightFit(at(0.05, 0.95), at(0.35, 0.65))!;
  assert.equal(f.close, false);
  assert.ok(f.how.includes('harder'));
});

test('distance is 1 exactly at the key limit', () => {
  assert.ok(Math.abs(lightDistance({ key: 0.5, spread: 0.6 }, { key: 0.5 + KEY_LIMIT, spread: 0.6 }) - 1) < 1e-9);
});

test('nearest light: closest first, only those within the limit and nearer than the reference', () => {
  const mine = { key: 0.3, spread: 0.6 };
  const board = [
    { id: 'far', tone: { key: 0.8, spread: 0.6 } },
    { id: 'near', tone: { key: 0.31, spread: 0.6 } },
    { id: 'mid', tone: { key: 0.38, spread: 0.6 } },
    { id: 'unread', tone: null },
  ];
  assert.deepEqual(nearestLight(mine, board).map((b) => b.id), ['near', 'mid']);
  assert.deepEqual(nearestLight(mine, board, 0.1).map((b) => b.id), ['near']);
});
