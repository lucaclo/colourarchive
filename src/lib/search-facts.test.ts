import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFacts, type FactPhoto } from './search-facts.ts';

const P: FactPhoto[] = [
  { id: 'a', medium: 'digital', captured: '2026-08-16T10:00:00', camera: 'SONY ILCE-7CM2', lens: 'FE 35mm F2.8 ZA', genre: 'landscape', chapter: 'Blue' },
  { id: 'b', medium: 'digital', captured: '2025-12-02T10:00:00', camera: 'SONY ILCE-6400', lens: 'E PZ 16-50mm F3.5-5.6 OSS', genre: 'street', chapter: 'Deep Yellow' },
  { id: 'c', medium: 'digital', captured: '2026-05-02T10:00:00', camera: 'RICOH IMAGING COMPANY, LTD. RICOH GR IIIx', lens: 'GR LENS 26mm F2.8', genre: 'street', chapter: 'Yellow' },
  // Film: its date is the scan's.
  { id: 'd', medium: 'film', captured: '2026-08-01T10:00:00', camera: 'Leica Mini Zoom', genre: 'portrait', chapter: 'Blue' },
  { id: 'e', medium: 'digital', captured: '2025-08-20T10:00:00', camera: 'SONY ILCE-7CM2', lens: 'Viltrox 28mm F4.5 FE', genre: 'architecture', chapter: 'Red' },
];
const ask = (q: string) => {
  const { ids, rest } = readFacts(q, P);
  return [ids === null ? null : ids.join(''), rest];
};

test('each kind of fact, alone', () => {
  assert.deepEqual(ask('August 2026'), ['a', '']);
  assert.deepEqual(ask('august'), ['ae', '']);
  assert.deepEqual(ask('2025'), ['be', '']);
  assert.deepEqual(ask('Sony'), ['abe', '']);
  assert.deepEqual(ask('a7C II'), ['ae', '']);
  assert.deepEqual(ask('GR IIIx'), ['c', '']);
  assert.deepEqual(ask('Ricoh'), ['c', '']);
  assert.deepEqual(ask('leica'), ['d', '']);
  assert.deepEqual(ask('35mm'), ['a', '']);
  assert.deepEqual(ask('16-50'), ['b', '']);
  assert.deepEqual(ask('28 mm'), ['e', '']);
  assert.deepEqual(ask('Viltrox'), ['e', '']);
  assert.deepEqual(ask('film'), ['d', '']);
  assert.deepEqual(ask('35mm film'), ['d', '']);
  assert.deepEqual(ask('digital'), ['abce', '']);
  assert.deepEqual(ask('street'), ['bc', '']);
  assert.deepEqual(ask('landscapes'), ['a', '']);
  assert.deepEqual(ask('yellow'), ['c', '']);
  assert.deepEqual(ask('deep yellow'), ['b', '']);
});

test('facts of one kind widen, kinds narrow', () => {
  assert.deepEqual(ask('2025 2026'), ['abce', '']);
  assert.deepEqual(ask('Sony 2025'), ['be', '']);
  assert.deepEqual(ask('Sony street'), ['b', '']);
  assert.deepEqual(ask('Sony 35mm'), ['a', '']);
  assert.deepEqual(ask('Ricoh 2025'), ['', '']);
});

test('what’s left goes to the picture search, without the small words beside a fact', () => {
  assert.deepEqual(ask('boat August 2026'), ['a', 'boat']);
  assert.deepEqual(ask('a boat on film, in August'), ['', 'a boat']);
  assert.deepEqual(ask('photos of temples from 2025'), ['be', 'photos of temples']);
  assert.deepEqual(ask('photos from 2025'), ['be', '']);
  assert.deepEqual(ask('2025 pictures'), ['be', '']);
});

test('may, march and 2025 inside a longer phrase', () => {
  assert.deepEqual(ask('may'), ['c', '']);
  assert.deepEqual(ask('May 2026'), ['c', '']);
  assert.deepEqual(ask('boats in May'), ['c', 'boats']);
  assert.deepEqual(ask('flowers that may bloom'), [null, 'flowers that may bloom']);
  assert.deepEqual(ask('a protest march'), [null, 'a protest march']);
  assert.deepEqual(ask('new year 2025 fireworks'), ['be', 'new year fireworks']);
});

test('a film photo never matches a month or a year', () => {
  for (const q of ['August', '2026', 'August 2026']) assert.ok(!readFacts(q, P).ids?.includes('d'), q);
  assert.deepEqual(ask('film 2026'), ['', '']);
});

test('unknown words all reach the picture search, as typed', () => {
  for (const q of ['temple', 'red-roofed Temple by the sea', 'zoom', 'macro', 'mini', 'lens', 'company', 'six 6 people', 'mar']) {
    assert.deepEqual(ask(q), [null, q], q);
  }
});

test('each fact read comes back as a piece, with the query without it', () => {
  const pieces = (q: string) => readFacts(q, P).pieces.map((p) => [p.label, p.without]);
  assert.deepEqual(pieces('2025 film sea'), [['2025', 'film sea'], ['Film', '2025 sea']]);
  assert.deepEqual(pieces('august'), [['August', '']]);
  assert.deepEqual(pieces('aug 2025'), [['August', '2025'], ['2025', 'aug']]);
  assert.deepEqual(pieces('sony'), [['Sony', '']]);
  assert.deepEqual(pieces('Sony a7C'), [['Sony a7C', '']]);
  assert.deepEqual(pieces('SONY ILCE-7CM2'), [['SONY ILCE-7CM2', '']]);
  assert.deepEqual(pieces('28 mm'), [['28mm', '']]);
  assert.deepEqual(pieces('deep yellow street'), [['Deep Yellow', 'street'], ['Street', 'deep yellow']]);
  assert.deepEqual(pieces('a boat on film, in August'), [['Film', 'a boat in August'], ['August', 'a boat on film']]);
  assert.deepEqual(pieces('photos from 2025'), [['2025', '']]);
  assert.deepEqual(pieces('2025 pictures of the sea'), [['2025', 'the sea']]);
  assert.deepEqual(pieces('boats in May'), [['May', 'boats']]);
  assert.deepEqual(pieces('temple'), []);
});

test('a camera, a lens, a month and a chapter as the Details write them are each one fact', () => {
  for (const [q, ids] of [['SONY ILCE-7CM2', 'ae'], ['FE 35mm F2.8 ZA', 'a'], ['E PZ 16-50mm F3.5-5.6 OSS', 'b'], ['RICOH IMAGING COMPANY, LTD. RICOH GR IIIx', 'c'], ['GR LENS 26mm F2.8', 'c'], ['Leica Mini Zoom', 'd'], ['August 2025', 'e'], ['Deep Yellow', 'b'], ['Blue', 'ad']]) {
    const f = readFacts(q, P);
    assert.deepEqual([f.ids?.join(''), f.rest], [ids, ''], q);
  }
});

test('small words after a fact go with it: "portrait of a dog" looks like "dog"', () => {
  const photos = [{ id: 'p', genre: 'portrait' }] as unknown as FactPhoto[];
  const r = readFacts('portrait of a dog', photos);
  assert.equal(r.rest, 'dog');
  assert.equal(r.pieces[0].without, 'a dog');
});
