import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayGap, notSeenLately, thisDay } from './resurface';

const D = (s: string) => new Date(s);

test('day gap ignores the year and wraps at New Year', () => {
  assert.equal(dayGap(D('2023-12-29T10:00:00Z'), D('2026-12-28T00:00:00Z')), 1);
  assert.equal(dayGap(D('2023-01-02T00:00:00Z'), D('2026-12-30T00:00:00Z')), 3);
  assert.equal(dayGap(D('2023-07-03T00:00:00Z'), D('2026-12-07T00:00:00Z')) > 7, true);
});

test('this day: other years only, within a week, nearest day then newest year', () => {
  const photos = [
    { id: 'same-year', capturedAt: '2026-12-06T00:00:00Z' },
    { id: 'y23-gap1', capturedAt: '2023-12-08T00:00:00Z' },
    { id: 'y25-gap1', capturedAt: '2025-12-06T00:00:00Z' },
    { id: 'y24-gap0', capturedAt: '2024-12-07T00:00:00Z' },
    { id: 'far', capturedAt: '2024-07-03T00:00:00Z' },
    { id: 'film', capturedAt: null },
  ];
  assert.deepEqual(thisDay(photos, D('2026-12-07T12:00:00Z')), ['y24-gap0', 'y25-gap1', 'y23-gap1']);
  assert.deepEqual(thisDay([{ id: 'far', capturedAt: '2024-07-03T00:00:00Z' }], D('2026-12-07T00:00:00Z')), []);
});

test('not seen lately: longest ago first, then never opened, recent ones never', () => {
  const now = D('2026-12-07T00:00:00Z');
  const seen = { a: '2026-12-01T00:00:00Z', b: '2025-01-01T00:00:00Z', c: '2026-01-01T00:00:00Z' };
  assert.deepEqual(notSeenLately(['a', 'b', 'c', 'd', 'e'], seen, now), ['b', 'c', 'd', 'e']);
});

test('not seen lately: capped, and spread across the archive rather than its first chapter', () => {
  const ids = Array.from({ length: 100 }, (_, i) => `p${i}`);
  const got = notSeenLately(ids, {}, D('2026-12-07T00:00:00Z'), 90, 4);
  assert.deepEqual(got, ['p0', 'p25', 'p50', 'p75']);
});

test('everything seen lately: empty, so the menu row hides', () => {
  assert.deepEqual(notSeenLately(['a'], { a: '2026-12-06T00:00:00Z' }, D('2026-12-07T00:00:00Z')), []);
});
