import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onceKeys } from './once-key';

test('a retry with the same key gets the first answer', () => {
  const k = onceKeys<string>();
  k.set('abcd-1234-efgh', 'fb-1', 0);
  assert.equal(k.get('abcd-1234-efgh', 1000), 'fb-1');
});
test('no key, or a malformed one, never matches', () => {
  const k = onceKeys<string>();
  k.set('', 'x'); k.set('a b', 'y');
  assert.equal(k.get(''), undefined);
  assert.equal(k.get('a b'), undefined);
});
test('keys are forgotten after a quarter of an hour', () => {
  const k = onceKeys<string>();
  k.set('abcd-1234-efgh', 'fb-1', 0);
  assert.equal(k.get('abcd-1234-efgh', 16 * 60_000), undefined);
});
