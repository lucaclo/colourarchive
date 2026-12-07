import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bandBackground, colourCalendar, type CalendarPhoto } from './colour-calendar';
import { readFacts } from './search-facts';

const O = (H: number) => ({ L: 0.6, C: 0.1, H });
const P = (id: string, capturedAt: string | undefined, medium = 'digital', H = 0): CalendarPhoto => ({ id, capturedAt, medium, oklch: O(H) });

test('buckets by the stored UTC month, not the local one', () => {
  const photos = [
    P('mar-end-utc', '2023-03-31T23:30:00.000Z'), // 1 April in Paris; still March here
    P('apr-start', '2023-04-01T00:10:00.000Z'),
    P('mar-mid', '2023-03-12T12:00:00.000Z'),
  ];
  const cal = colourCalendar(photos);
  assert.deepEqual(cal.map((m) => [m.key, m.label, m.slices.map((s) => s.id)]), [
    ['2023-04', 'April 2023', ['apr-start']],
    ['2023-03', 'March 2023', ['mar-mid', 'mar-end-utc']],
  ]);
});

test("a row's count is what its search finds", () => {
  const photos = [
    P('a', '2023-03-31T23:30:00.000Z'), P('b', '2023-03-01T00:00:00.000Z'), P('c', '2023-04-01T00:10:00.000Z'),
    P('film', '2023-03-15T10:00:00.000Z', 'film'), { id: 'unset', capturedAt: '2023-03-20T10:00:00.000Z', oklch: O(0) }, // no medium yet (#109): the search counts it
  ];
  const facts = photos.map((p) => ({ id: p.id, medium: p.medium, captured: p.capturedAt ?? undefined }));
  for (const m of colourCalendar(photos)) {
    assert.deepEqual(readFacts(m.label, facts).ids?.sort(), m.slices.map((s) => s.id).sort(), m.label);
  }
  assert.deepEqual(colourCalendar(photos).find((m) => m.key === '2023-03')?.slices.map((s) => s.id), ['b', 'unset', 'a']);
});

test('newest month first, across years', () => {
  const cal = colourCalendar([P('a', '2022-12-05T00:00:00Z'), P('b', '2024-01-02T00:00:00Z'), P('c', '2023-06-01T00:00:00Z'), P('d', '2024-02-01T00:00:00Z')]);
  assert.deepEqual(cal.map((m) => m.key), ['2024-02', '2024-01', '2023-06', '2022-12']);
});

test('film, undated and unreadable dates are left out', () => {
  const cal = colourCalendar([
    P('film', '2023-03-01T00:00:00Z', 'film'), P('none', undefined), P('bad', 'yesterday'), P('old', '1850-01-01T00:00:00Z'),
  ]);
  assert.deepEqual(cal, []);
});

test('at most 60 months; the oldest are dropped', () => {
  const photos: CalendarPhoto[] = [];
  for (let i = 0; i < 75; i++) {
    const d = new Date(Date.UTC(2015, i, 10));
    photos.push(P(`m${i}`, d.toISOString()));
  }
  const cal = colourCalendar(photos);
  assert.equal(cal.length, 60);
  assert.equal(cal[0].key, '2021-03'); // month 74 from Jan 2015
  assert.equal(cal[59].key, '2016-04'); // months 0–14 dropped
  assert.equal(colourCalendar(photos, 3).length, 3);
});

test('slices run in capture order, each its own photo colour', () => {
  const cal = colourCalendar([
    P('late', '2023-03-20T18:00:00.000Z', 'digital', 30),
    P('early', '2023-03-02T08:00:00.000Z', 'digital', 200),
    P('mid', '2023-03-10T12:00:00+00:00', 'digital', 90),
  ]);
  assert.deepEqual(cal[0].slices.map((s) => [s.id, s.oklch.H]), [['early', 200], ['mid', 90], ['late', 30]]);
});

test('band background: equal hard-edged slices', () => {
  assert.equal(bandBackground([]), 'transparent');
  assert.equal(bandBackground(['red']), 'red');
  assert.equal(bandBackground(['red', 'blue', 'green', 'black']), 'linear-gradient(to right, red 0% 25%, blue 25% 50%, green 50% 75%, black 75% 100%)');
});
