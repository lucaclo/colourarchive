import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isNearDuplicate } from './near-duplicate';
import type { Photo } from './types';

const photo = (id: string, embedding: number[] | undefined, capturedAt?: string) =>
  ({ id, embedding, exif: capturedAt ? { capturedAt } : {} }) as unknown as Photo;
const e = [1, 0, 0, 0];

test('the same frame a minute apart is a near duplicate', () =>
  assert.equal(isNearDuplicate(photo('a', e, '2026-08-01T10:00:00Z'), photo('b', e, '2026-08-01T10:01:00Z')), true));
test('the same look hours apart is a revisit, not a duplicate', () =>
  assert.equal(isNearDuplicate(photo('a', e, '2026-08-01T10:00:00Z'), photo('b', e, '2026-08-01T15:00:00Z')), false));
test('no embedding, nothing to compare', () =>
  assert.equal(isNearDuplicate(photo('a', undefined), photo('b', e)), false));
