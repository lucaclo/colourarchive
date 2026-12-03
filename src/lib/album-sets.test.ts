import { test } from 'node:test';
import assert from 'node:assert/strict';
import { colourAlbumName, colourShares, notInAlbum, sortAlbum, suggestAlbumName, NAME_MAX } from './album-sets';

const aug = { genre: 'landscape', chapter: 'Green', medium: 'digital', captured: '2026-08-16T10:00:00.000Z' };

test('a name from one photo: its genre, month and year', () => {
  assert.equal(suggestAlbumName([aug]), 'Landscape, August 2026');
});

test('a name from several: what they share, and no more', () => {
  const july = { ...aug, captured: '2026-07-01T10:00:00.000Z' };
  const last = { ...aug, captured: '2025-08-16T10:00:00.000Z' };
  const street = { ...aug, genre: 'street' };
  assert.equal(suggestAlbumName([aug, { ...aug, chapter: 'Blue' }]), 'Landscape, August 2026');
  assert.equal(suggestAlbumName([aug, july]), 'Landscape, 2026', 'a shared year only');
  assert.equal(suggestAlbumName([aug, last]), 'Landscape', 'the same month of two years is not a shared month');
  assert.equal(suggestAlbumName([aug, street]), 'Green, August 2026', 'no shared genre: the colour chapter');
  assert.equal(suggestAlbumName([aug, { ...street, chapter: 'Blue' }]), 'August 2026');
  assert.equal(suggestAlbumName([aug, { ...last, genre: 'street', chapter: 'Blue' }]), '', 'nothing shared');
  assert.equal(suggestAlbumName([]), '');
});

test('film adds no date: its date is the scan’s', () => {
  const film = { ...aug, medium: 'film' };
  assert.equal(suggestAlbumName([film]), 'Landscape');
  assert.equal(suggestAlbumName([film, film]), 'Landscape');
  assert.equal(suggestAlbumName([aug, film]), 'Landscape', 'one undated photo, so no date is shared');
});

test('a photo with no genre or date', () => {
  assert.equal(suggestAlbumName([{ medium: 'digital', chapter: 'Green', genre: '' }]), 'Green');
  assert.equal(suggestAlbumName([{ medium: 'digital', chapter: 'Green', captured: 'nonsense' }]), 'Green');
  assert.equal([...suggestAlbumName([{ chapter: 'x'.repeat(90) }])].length, NAME_MAX);
});

test('an album from colours is named after the nearest chapters', () => {
  const chapters = [{ name: 'Red', hex: '#b0403a' }, { name: 'Green', hex: '#4a7a3a' }, { name: 'Blue', hex: '#3a5f9a' }];
  assert.equal(colourAlbumName(['#b0403a'], chapters), 'Red');
  assert.equal(colourAlbumName(['#2f55a0'], chapters), 'Blue', 'not a chapter’s exact colour');
  assert.equal(colourAlbumName(['#b0403a', '#3a5f9a'], chapters), 'Red and Blue');
  assert.equal(colourAlbumName(['#b0403a', '#b5453f'], chapters), 'Red', 'two reds are one chapter');
  assert.equal(colourAlbumName(['nope'], chapters), '');
  assert.equal(colourAlbumName(['#b0403a'], []), '');
});

const p = (id: string, rank: number, captured?: string, medium = 'digital') => ({ id, rank, captured, medium });
const ids = (list: { id: string }[]) => list.map((x) => x.id).join('');

test('sort by colour is the Archive’s order, film included', () => {
  assert.equal(ids(sortAlbum([p('c', 9), p('a', 1, undefined, 'film'), p('b', 4)], 'colour')), 'abc');
});

test('sort by date: oldest first, film and undated after, in the order they had', () => {
  const list = [
    p('x', 0, '2020-01-01T00:00:00Z', 'film'),
    p('b', 1, '2026-08-16T10:00:00Z'),
    p('y', 2),
    p('a', 3, '2025-01-01T00:00:00Z'),
    p('z', 4, '2019-01-01T00:00:00Z', 'film'),
  ];
  assert.equal(ids(sortAlbum(list, 'date')), 'abxyz');
  assert.equal(ids(list), 'xbyaz', 'the list given is left alone');
});

test('sort by date: equal dates keep their order', () => {
  const t = '2026-08-16T10:00:00Z';
  assert.equal(ids(sortAlbum([p('c', 2, t), p('a', 1, t), p('b', 3, t)], 'date')), 'cab');
});

test('the share of each colour, in the order of the chapters', () => {
  assert.deepEqual(colourShares([2, 2, 2]), [{ chapter: 2, count: 3 }]);
  assert.deepEqual(colourShares([5, 0, 5, 3, 0, 0]), [{ chapter: 0, count: 3 }, { chapter: 3, count: 1 }, { chapter: 5, count: 2 }]);
  assert.deepEqual(colourShares([5, 0, 5]), [{ chapter: 0, count: 1 }, { chapter: 5, count: 2 }], 'after a photo is removed');
  assert.deepEqual(colourShares([]), []);
});

test('not in an album: a private one counts, and a photo in two is counted once', () => {
  const albums = [{ photos: ['a', 'b'], public: false }, { photos: ['b', 'gone'], public: true }];
  assert.deepEqual(notInAlbum(['a', 'b', 'c', 'd'], albums), ['c', 'd']);
  assert.deepEqual(notInAlbum(['a', 'b', 'c', 'd', 'gone'], albums), ['c', 'd'], 'a removed photo, restored, is back in its album');
  assert.deepEqual(notInAlbum(['a'], []), ['a']);
});
