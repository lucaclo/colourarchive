import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRange } from './range.mjs';

test('a range inside the file is answered as asked', () => {
  assert.deepEqual(parseRange('bytes=0-99', 1000), { start: 0, end: 99 });
  assert.deepEqual(parseRange('bytes=0-1', 1000), { start: 0, end: 1 }, 'Safari’s first probe');
  assert.deepEqual(parseRange('bytes=500-', 1000), { start: 500, end: 999 });
  assert.deepEqual(parseRange('bytes=-100', 1000), { start: 900, end: 999 });
  assert.deepEqual(parseRange(' Bytes=10-20 ', 1000), { start: 10, end: 20 });
});

test('a range past the end is cut to the file', () => {
  assert.deepEqual(parseRange('bytes=900-5000', 1000), { start: 900, end: 999 });
  assert.deepEqual(parseRange('bytes=-5000', 1000), { start: 0, end: 999 });
});

test('a range that starts past the end is unsatisfiable', () => {
  assert.equal(parseRange('bytes=1000-', 1000), 'unsatisfiable');
  assert.equal(parseRange('bytes=2000-3000', 1000), 'unsatisfiable');
  assert.equal(parseRange('bytes=-0', 1000), 'unsatisfiable');
  assert.equal(parseRange('bytes=0-', 0), 'unsatisfiable');
});

test('no header, several ranges or nonsense: the whole file', () => {
  for (const header of [undefined, '', 'bytes=', 'bytes=-', 'items=0-5', 'bytes=0-1,5-9', 'bytes=abc', 'bytes=20-10']) {
    assert.equal(parseRange(header, 1000), null, String(header));
  }
});
