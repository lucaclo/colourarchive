import { test } from 'node:test';
import assert from 'node:assert/strict';
import { photoOfDay, type DatedPhoto } from './photo-of-day.ts';

const at = (day: number, hour = 12) => new Date(2026, 6, day, hour);
const P: DatedPhoto[] = ['c3', 'a1', 'f6', 'b2', 'e5'].map((id) => ({ id, added: at(1) }));
const run = (photos: DatedPhoto[], from: number, n: number) => Array.from({ length: n }, (_, i) => photoOfDay(photos, at(from + i)));

test('the same photo all day, a different one tomorrow', () => {
  assert.equal(photoOfDay(P, at(9, 0)), photoOfDay(P, at(9, 23)));
  assert.notEqual(photoOfDay(P, at(9)), photoOfDay(P, at(10)));
});

test('every photo has its turn before any comes back', () => {
  for (const from of [2, 7, 300]) assert.equal(new Set(run(P, from, 5)).size, 5);
  assert.deepEqual(run(P, 2, 5), run(P, 7, 5));
});

test('adding a photo doesn’t change today’s; its turn comes next', () => {
  for (let day = 2; day < 40; day++) {
    const more = [...P, { id: '00', added: at(day, 9) }, { id: 'ff', added: at(day, 10) }];
    assert.equal(photoOfDay(more, at(day)), photoOfDay(P, at(day)), `day ${day}`);
    // Those still waiting for their first turn, and the new ones, come before any repeat.
    const left = Math.max(0, 5 - (day - 1)) + 2;
    assert.ok(run(more, day + 1, left).includes('00') && run(more, day + 1, left).includes('ff'), `day ${day}`);
  }
});

test('the first day keeps the first photo, however many follow it', () => {
  assert.equal(photoOfDay([{ id: 'z', added: at(1, 9) }], at(1, 20)), 'z');
  assert.equal(photoOfDay([{ id: 'z', added: at(1, 9) }, { id: 'a', added: at(1, 11) }], at(1, 20)), 'z');
  assert.equal(photoOfDay([], at(1)), null);
  // A clock set back to before the archive began.
  assert.ok(photoOfDay(P, new Date(2020, 0, 1)));
});

test('a large archive is quick', () => {
  const many = Array.from({ length: 5000 }, (_, i) => ({ id: ((i * 2654435761) >>> 0).toString(16), added: new Date(2026, 0, i % 900) }));
  const t = performance.now();
  photoOfDay(many, new Date(2036, 0, 1));
  assert.ok(performance.now() - t < 250);
});
