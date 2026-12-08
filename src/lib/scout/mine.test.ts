import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isLatLon, mineFeatures, minePinSize, parseHeadings, parsePlacedLocations, placesOf, resolveMinePhotos, withNeighbour, type MineChapterInput } from './mine.ts';

const photo = (id: string, exif: MineChapterInput['photos'][number]['exif'] = {}) => ({
  id,
  placeholder: 'data:,',
  derivatives: [
    { width: 1280, avif: `/img/${id}-1280.avif` },
    { width: 640, avif: `/img/${id}-640.avif` },
  ],
  exif,
});
const chapter = (photos: MineChapterInput['photos']): MineChapterInput => ({ name: 'Blue', colour: 'oklch(0.5 0.1 240)', photos });

describe('isLatLon', () => {
  it('accepts a real coordinate, including the edges', () => {
    assert.equal(isLatLon({ lat: 51.5, lon: -0.12 }), true);
    assert.equal(isLatLon({ lat: -90, lon: 180 }), true);
  });
  it('refuses out-of-range, non-finite and non-numeric values', () => {
    assert.equal(isLatLon({ lat: 91, lon: 0 }), false);
    assert.equal(isLatLon({ lat: 0, lon: -180.1 }), false);
    assert.equal(isLatLon({ lat: NaN, lon: 0 }), false);
    assert.equal(isLatLon({ lat: '51', lon: 0 }), false);
    assert.equal(isLatLon(null), false);
  });
});

describe('parsePlacedLocations', () => {
  it('keeps valid entries and drops the rest without failing', () => {
    const parsed = parsePlacedLocations({ a: { lat: 1, lon: 2, extra: true }, b: { lat: 200, lon: 0 }, c: 'x' });
    assert.deepEqual(parsed, { a: { lat: 1, lon: 2 } });
  });
  it('reads anything that is not an object as no placements', () => {
    assert.deepEqual(parsePlacedLocations(null), {});
    assert.deepEqual(parsePlacedLocations([{ lat: 1, lon: 2 }]), {});
  });
});

describe('resolveMinePhotos', () => {
  it('uses the smallest derivative as the thumbnail', () => {
    const [mine] = resolveMinePhotos([chapter([photo('p')])], {});
    assert.equal(mine.thumb, '/img/p-640.avif');
  });
  it('leaves a photo with neither source unlocated, but still lists it', () => {
    const [mine] = resolveMinePhotos([chapter([photo('p')])], {});
    assert.equal(mine.lat, undefined);
    assert.equal(mine.source, undefined);
  });
  it('pins a photo from its GPS when nothing was placed', () => {
    const [mine] = resolveMinePhotos([chapter([photo('p', { location: { lat: 10, lon: 20 } })])], {});
    assert.deepEqual([mine.lat, mine.lon, mine.source], [10, 20, 'gps']);
  });
  it('a hand placement wins over GPS', () => {
    const [mine] = resolveMinePhotos(
      [chapter([photo('p', { location: { lat: 10, lon: 20 } })])],
      { p: { lat: 1, lon: 2 } },
    );
    assert.deepEqual([mine.lat, mine.lon, mine.source], [1, 2, 'placed']);
  });
  it('ignores a malformed GPS position rather than pinning it at 0,0', () => {
    const [mine] = resolveMinePhotos([chapter([photo('p', { location: { lat: NaN, lon: 0 } })])], {});
    assert.equal(mine.lat, undefined);
  });
  it('skips a photo with no derivative, since there is nothing to draw', () => {
    const bare = { ...photo('p'), derivatives: [] };
    assert.deepEqual(resolveMinePhotos([chapter([bare])], {}), []);
  });
});

describe('mineFeatures', () => {
  it('emits only located photos, each carrying its index in the full list', () => {
    const photos = resolveMinePhotos([chapter([photo('a'), photo('b')])], { b: { lat: 3, lon: 4 } });
    const { features } = mineFeatures(photos);
    assert.equal(features.length, 1);
    assert.deepEqual(features[0].geometry.coordinates, [4, 3]);
    assert.deepEqual(features[0].properties, { id: 'b', order: 1 });
  });
});

describe('minePinSize', () => {
  it('is full size from street level in and half size on the globe', () => {
    assert.equal(minePinSize(15), 44);
    assert.equal(minePinSize(12), 44);
    assert.equal(minePinSize(3), 22);
    assert.equal(minePinSize(1), 22);
  });
  it('grows steadily in between', () => {
    assert.ok(minePinSize(6) > 22 && minePinSize(6) < minePinSize(9) && minePinSize(9) < 44);
  });
});

it('issue #139: private GPS, and placements accepted from the iPhone', () => {
  const chapter = (photos: MineChapterInput['photos']) => [{ name: 'Red', colour: 'red', photos }];
  const mk = (id: string): MineChapterInput['photos'][number] => ({ id, placeholder: '', derivatives: [{ width: 320, avif: `/img/${id}.avif` }], exif: {} });
  const out = resolveMinePhotos(chapter([mk('g'), mk('p'), mk('h')]), { p: { lat: 1, lon: 1, via: 'phone' }, h: { lat: 2, lon: 2 } }, { g: { lat: 3, lon: 3 }, h: { lat: 9, lon: 9 } });
  assert.deepEqual(out.map((m) => [m.id, m.source, m.lat]), [['g', 'gps', 3], ['p', 'phone', 1], ['h', 'placed', 2]]);
  assert.deepEqual(parsePlacedLocations({ a: { lat: 1, lon: 2, via: 'phone' }, b: { lat: 1, lon: 2, via: 'x' } }), { a: { lat: 1, lon: 2, via: 'phone' }, b: { lat: 1, lon: 2 } });
});

describe('Plan again: only with another photo taken within 10 km', () => {
  // Tower Bridge, St Paul's (2.3 km away) and Brighton (75 km away).
  const placed = { a: { lat: 51.5055, lon: -0.0754 }, b: { lat: 51.5138, lon: -0.0984 }, c: { lat: 50.8225, lon: -0.1372 } };
  it('pairs the near ones and leaves the far one alone', () => {
    const near = withNeighbour(placesOf([photo('a'), photo('b'), photo('c'), photo('d')], placed));
    assert.deepEqual([...near].sort(), ['a', 'b']);
  });
  it('counts GPS as well as a hand placing, the hand first', () => {
    const at = placesOf([photo('a'), photo('g', { location: { lat: 51.51, lon: -0.08 } })], { a: placed.a }, {});
    assert.deepEqual([...withNeighbour(at)].sort(), ['a', 'g']);
    assert.deepEqual(placesOf([photo('a')], { a: placed.a }, { a: placed.c }).get('a'), placed.a);
  });
  it('a photo alone, or with no place, has none', () => {
    assert.equal(withNeighbour(placesOf([photo('a'), photo('c')], placed)).size, 0);
    assert.equal(withNeighbour(new Map()).size, 0);
  });
  it('keeps Plan again off a lone photo in Scout too', () => {
    const lens = { focalLength: '35 mm', camera: 'SONY ILCE-7M4' };
    const photos = resolveMinePhotos([chapter([{ ...photo('a', lens), medium: 'digital', width: 6000, height: 4000 } as never, { ...photo('c', lens), medium: 'digital', width: 6000, height: 4000 } as never])], placed);
    assert.ok(photos.every((p) => !p.plan));
    const pair = resolveMinePhotos([chapter([{ ...photo('a', lens), medium: 'digital', width: 6000, height: 4000 } as never, { ...photo('b', lens), medium: 'digital', width: 6000, height: 4000 } as never])], placed);
    assert.ok(pair.every((p) => p.plan), 'two near each other both have it');
  });
});

describe('issue #222: which way the camera faced', () => {
  it('keeps a valid heading on a placement, and a bare heading for a GPS-placed photo', () => {
    const file = { a: { lat: 1, lon: 2, heading: 90 }, b: { lat: 1, lon: 2, heading: 400 }, g: { heading: 45 }, x: { heading: 'n' } };
    assert.deepEqual(parsePlacedLocations(file), { a: { lat: 1, lon: 2, heading: 90 }, b: { lat: 1, lon: 2 } });
    assert.deepEqual(parseHeadings(file), { a: 90, g: 45 });
  });
  it('the camera’s own heading first, then one set here; field of view and the real instant', () => {
    const lens = { focalLength: '35mm', camera: 'SONY ILCE-7CM2', capturedAt: '2026-06-01T09:00:00.000Z', offset: '-03:00' };
    const mk = (id: string) => ({ ...photo(id, lens), medium: 'digital' as const, width: 6000, height: 4000 });
    const out = resolveMinePhotos(
      [chapter([mk('placed'), mk('gps'), mk('bare'), mk('nowhere')])],
      { placed: { lat: 40, lon: -40, heading: 20 }, bare: { lat: 40, lon: -40 } },
      { gps: { lat: 40, lon: -40.01, heading: 300 } },
      { headings: { gps: 10 }, timeZoneOf: () => 'UTC' },
    );
    assert.deepEqual(out.map((p) => p.heading), [20, 300, undefined, undefined]);
    // The camera's offset wins over the zone: 09:00 at −03:00 is 12:00 UTC.
    assert.equal(out[0].takenAt, '2026-06-01T12:00:00.000Z');
    assert.ok(Math.abs(out[0].hfov! - 54.3) < 0.05);
    assert.equal(out[3].takenAt, undefined, 'no place, nothing to light');
  });
  it('with no offset, the wall clock is read in the place’s zone', () => {
    const p = { ...photo('z', { capturedAt: '2026-06-01T09:00:00.000Z' }), medium: 'digital' as const };
    const [mine] = resolveMinePhotos([chapter([p])], { z: { lat: 40, lon: -40 } }, {}, { timeZoneOf: () => 'Etc/GMT+3' });
    assert.equal(mine.takenAt, '2026-06-01T12:00:00.000Z');
    assert.equal(mine.hfov, 50, 'no lens: the assumed 50°');
  });
});
