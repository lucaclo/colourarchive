import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import {
  applyAlbumOp, changeAlbums, cleanName, makeSlug, readAlbums, resolveAlbum, resolveAlbums, albumView, photosById, slugBase,
  IDS_MAX, type Album,
} from './albums.ts';
import type { Manifest, Photo } from './types.ts';

const photo = (id: string): Photo => ({
  id,
  filename: `${id}.jpg`,
  ext: 'jpg',
  width: 3,
  height: 2,
  bytes: 1,
  oklch: { L: 0.5, C: 0.1, H: 0 },
  autoChapter: 'x',
  chapter: 'x',
  autoMedium: 'digital',
  medium: 'digital',
  placeholder: '',
  derivatives: [],
  exif: {},
  addedAt: '2026-01-01T00:00:00.000Z',
});

const manifest = (ids: string[]): Manifest => ({
  generatedAt: '',
  count: ids.length,
  chapters: [{ key: 'x', name: 'X', oklch: { L: 0.5, C: 0.1, H: 0 }, photos: ids.map(photo) }],
});

const T0 = new Date('2026-12-01T10:00:00.000Z');
const T1 = new Date('2026-12-01T11:00:00.000Z');

/** The change as a page sends it: naming its album by slug and created, unless the test gives its own created. */
function named(albums: Album[], body: unknown): unknown {
  if (!body || typeof body !== 'object' || Array.isArray(body) || 'created' in body) return body;
  const slug = (body as { slug?: unknown }).slug;
  return { ...body, created: albums.find((a) => a.slug === slug)?.created };
}

/** Apply ops in turn from no albums; each must succeed. */
function run(...bodies: unknown[]): Album[] {
  let albums: Album[] = [];
  for (const body of bodies) {
    const step = applyAlbumOp(albums, named(albums, body), T0);
    assert.equal(step.result.status, 200, JSON.stringify(step.result));
    albums = step.albums;
  }
  return albums;
}

const one = (albums: Album[], body: unknown, now = T1, known?: ReadonlySet<string>) =>
  applyAlbumOp(albums, named(albums, body), now, undefined, known);
const albumOf = (r: ReturnType<typeof one>) => (r.result as { album: Album }).album;
const errorOf = (r: ReturnType<typeof one>) => [r.result.status, (r.result as { error: string }).error];

describe('slugs', () => {
  it('folds accents, lowercases and joins words with hyphens', () => {
    assert.equal(slugBase('Été à Lisbonne'), 'ete-a-lisbonne');
    assert.equal(slugBase('  Smørrebrød & Straße!  '), 'smorrebrod-strasse');
    assert.equal(slugBase('Ærø, Łódź'), 'aero-lodz');
    assert.equal(slugBase('Night Walks — 2025'), 'night-walks-2025');
    assert.equal(slugBase('ＢＬＵＥ'), 'blue', 'full-width letters fold too');
  });

  it('gives a name with no Latin letters album-<6 hex>', () => {
    assert.equal(slugBase('東京の夜'), '');
    assert.match(makeSlug('東京の夜', []), /^album-[0-9a-f]{6}$/);
    assert.match(makeSlug('서울', []), /^album-[0-9a-f]{6}$/);
    assert.match(makeSlug('2024', []), /^album-[0-9a-f]{6}$/, 'digits are not letters');
    assert.equal(makeSlug('東京 Tokyo', []), 'tokyo');
  });

  it('is unique: -2, -3 after the first, and a fresh hex on a clash', () => {
    assert.equal(makeSlug('Blue', []), 'blue');
    assert.equal(makeSlug('Blue', ['blue']), 'blue-2');
    assert.equal(makeSlug('blue!', ['blue', 'blue-2']), 'blue-3');
    const hex = ['aaaaaa', 'aaaaaa', 'bbbbbb'];
    assert.equal(makeSlug('東京', ['album-aaaaaa'], () => hex.shift()!), 'album-bbbbbb');
  });

  it('collides through create too, and stays fixed after a rename', () => {
    const albums = run({ op: 'create', name: 'Blue' }, { op: 'create', name: 'blue' }, { op: 'create', name: 'BLUE ' });
    assert.deepEqual(albums.map((a) => a.slug), ['blue-3', 'blue-2', 'blue']);
    const renamed = albumOf(one(albums, { op: 'rename', slug: 'blue', name: 'Green' }));
    assert.equal(renamed.slug, 'blue');
    assert.equal(renamed.name, 'Green');
  });

  it('is never longer than a name may be', () => {
    const slug = makeSlug('a'.repeat(30) + ' ' + 'b'.repeat(29), []);
    assert.ok(slug.length <= 60, slug);
    assert.doesNotMatch(slug, /-$/);
  });
});

describe('names', () => {
  it('are 1 to 60 characters after trimming', () => {
    assert.deepEqual(cleanName('  Summer  '), { ok: true, name: 'Summer' });
    assert.deepEqual(cleanName('x'.repeat(60)), { ok: true, name: 'x'.repeat(60) });
    assert.deepEqual(cleanName('🌊'.repeat(60)), { ok: true, name: '🌊'.repeat(60) }, 'characters, not UTF-16 units');
    assert.deepEqual(cleanName('x'.repeat(61)), { ok: false, error: 'The name is longer than 60 characters' });
    assert.deepEqual(cleanName('   '), { ok: false, error: 'The name is empty' });
    assert.deepEqual(cleanName(''), { ok: false, error: 'The name is empty' });
    assert.deepEqual(cleanName(42), { ok: false, error: 'The name is empty' });
  });

  it('are checked on create and rename', () => {
    assert.deepEqual(errorOf(one([], { op: 'create', name: ' ' })), [400, 'The name is empty']);
    assert.deepEqual(errorOf(one([], { op: 'create', name: 'x'.repeat(61) })), [400, 'The name is longer than 60 characters']);
    const albums = run({ op: 'create', name: 'Keep' });
    assert.deepEqual(errorOf(one(albums, { op: 'rename', slug: 'keep', name: '' })), [400, 'The name is empty']);
    assert.equal(albumOf(one(albums, { op: 'rename', slug: 'keep', name: `  ${'y'.repeat(60)}  ` })).name, 'y'.repeat(60));
  });
});

describe('ops', () => {
  it('create: private, newest first, with photos if given', () => {
    const albums = run({ op: 'create', name: 'First' }, { op: 'create', name: 'Second', photos: ['a', 'b', 'a'] });
    assert.deepEqual(albums.map((a) => a.slug), ['second', 'first']);
    assert.deepEqual(albums[0], {
      slug: 'second', name: 'Second', photos: ['a', 'b'], public: false,
      created: T0.toISOString(), updated: T0.toISOString(),
    });
    assert.deepEqual(errorOf(one([], { op: 'create', name: 'X', photos: 'a' })), [400, 'Expected a list of photo ids']);
    assert.deepEqual(errorOf(one([], { op: 'create', name: 'X', photos: ['../x'] })), [400, 'Expected a list of photo ids']);
  });

  it('rename keeps everything else and moves updated', () => {
    const albums = run({ op: 'create', name: 'Old', photos: ['a'] });
    const r = albumOf(one(albums, { op: 'rename', slug: 'old', name: 'New' }));
    assert.deepEqual(r, { ...albums[0], name: 'New', updated: T1.toISOString() });
  });

  it('add appends new ids in order and skips ones already there', () => {
    const albums = run({ op: 'create', name: 'A', photos: ['a', 'b'] });
    assert.deepEqual(albumOf(one(albums, { op: 'add', slug: 'a', ids: ['c', 'a', 'd'] })).photos, ['a', 'b', 'c', 'd']);
    assert.deepEqual(errorOf(one(albums, { op: 'add', slug: 'a', ids: 'c' })), [400, 'Expected a list of photo ids']);
  });

  it('remove drops ids, and the cover with them', () => {
    const albums = run({ op: 'create', name: 'A', photos: ['a', 'b', 'c'] }, { op: 'cover', slug: 'a', id: 'b' });
    const r = albumOf(one(albums, { op: 'remove', slug: 'a', ids: ['b'] }));
    assert.deepEqual(r.photos, ['a', 'c']);
    assert.equal(r.cover, undefined);
    assert.equal(albumOf(one(albums, { op: 'remove', slug: 'a', ids: ['c'] })).cover, 'b');
  });

  it('order puts the ids sent into the places they held; ones not sent stay where they are', () => {
    const albums = run({ op: 'create', name: 'A', photos: ['a', 'x', 'b', 'c'] });
    assert.deepEqual(albumOf(one(albums, { op: 'order', slug: 'a', ids: ['c', 'a', 'b'] })).photos, ['c', 'x', 'a', 'b'], 'x, a removed photo, keeps its place');
    assert.deepEqual(albumOf(one(albums, { op: 'order', slug: 'a', ids: ['c', 'zzz', 'a'] })).photos, ['c', 'x', 'b', 'a'], 'an id not in the album is ignored, and b, not sent, stays put');
  });

  it('cover must be one of the album’s photos', () => {
    const albums = run({ op: 'create', name: 'A', photos: ['a', 'b'] });
    assert.equal(albumOf(one(albums, { op: 'cover', slug: 'a', id: 'b' })).cover, 'b');
    assert.deepEqual(errorOf(one(albums, { op: 'cover', slug: 'a', id: 'z' })), [400, 'That photo isn’t in the album']);
    assert.deepEqual(errorOf(one(albums, { op: 'cover', slug: 'a' })), [400, 'Expected a photo id']);
  });

  it('Plays as you scroll: on is kept with the album, off leaves nothing, and it reaches the page', async () => {
    const albums = run({ op: 'create', name: 'A', photos: ['a', 'b'] });
    const on = albumOf(one(albums, { op: 'coverScroll', slug: 'a', value: true }));
    assert.equal(on.coverScroll, true);
    assert.equal(albumView(on, photosById(manifest(['a', 'b']))).coverScroll, true, 'in what the page is handed');
    const off = albumOf(one([on], { op: 'coverScroll', slug: 'a', value: false }));
    assert.equal('coverScroll' in off, false);
    assert.deepEqual(errorOf(one(albums, { op: 'coverScroll', slug: 'a', value: 'yes' })), [400, 'Expected true or false']);
    // Through the file and back.
    const file = path.join(await fs.mkdtemp(path.join(os.tmpdir(), 'albums-')), 'albums.json');
    await fs.writeFile(file, JSON.stringify({ albums: [on, { ...off, slug: 'b', coverScroll: 'yes' }] }));
    assert.deepEqual((await readAlbums(file)).albums.map((a) => a.coverScroll), [true, undefined], 'only true is read as on');
  });

  it('A moving cover\'s title choice: kept with the album, one part at a time, nothing for auto and slide', async () => {
    const albums = run({ op: 'create', name: 'A', photos: ['a', 'b'] });
    const reveal = albumOf(one(albums, { op: 'coverTitle', slug: 'a', mode: 'reveal' }));
    assert.deepEqual([reveal.coverMode, reveal.coverReveal], ['reveal', undefined]);
    const focus = albumOf(one([reveal], { op: 'coverTitle', slug: 'a', reveal: 'focus' }));
    assert.deepEqual([focus.coverMode, focus.coverReveal], ['reveal', 'focus'], 'the mode stays');
    assert.equal(albumView(focus, photosById(manifest(['a', 'b']))).coverReveal, 'focus', 'in what the page is handed');
    const back = albumOf(one([focus], { op: 'coverTitle', slug: 'a', mode: 'auto', reveal: 'slide' }));
    assert.equal('coverMode' in back || 'coverReveal' in back, false);
    assert.deepEqual(errorOf(one(albums, { op: 'coverTitle', slug: 'a', mode: 'sideways' })), [400, 'Expected auto, front or reveal']);
    assert.deepEqual(errorOf(one(albums, { op: 'coverTitle', slug: 'a', reveal: 'spin' })), [400, 'Expected slide, rise or focus']);
    assert.deepEqual(errorOf(one(albums, { op: 'coverTitle', slug: 'a' })), [400, 'Expected a mode or a reveal']);
    const file = path.join(await fs.mkdtemp(path.join(os.tmpdir(), 'albums-')), 'albums.json');
    await fs.writeFile(file, JSON.stringify({ albums: [focus, { ...back, slug: 'b', coverMode: 'x', coverReveal: 'rise' }] }));
    assert.deepEqual((await readAlbums(file)).albums.map((a) => [a.coverMode, a.coverReveal]), [['reveal', 'focus'], [undefined, 'rise']]);
  });

  it('public takes true or false', () => {
    const albums = run({ op: 'create', name: 'A' });
    assert.equal(albumOf(one(albums, { op: 'public', slug: 'a', value: true })).public, true);
    assert.deepEqual(errorOf(one(albums, { op: 'public', slug: 'a', value: 'yes' })), [400, 'Expected true or false']);
  });

  it('delete answers with the albums left', () => {
    const albums = run({ op: 'create', name: 'A' }, { op: 'create', name: 'B' });
    const r = one(albums, { op: 'delete', slug: 'a' });
    assert.deepEqual((r.result as { albums: Album[] }).albums.map((a) => a.slug), ['b']);
    assert.deepEqual(r.albums.map((a) => a.slug), ['b']);
  });

  it('an unknown slug is 404 Album not found; an unknown op or body is 400', () => {
    const albums = run({ op: 'create', name: 'A' });
    for (const op of ['rename', 'add', 'remove', 'order', 'cover', 'public', 'delete']) {
      assert.deepEqual(errorOf(one(albums, { op, slug: 'nope', name: 'X', ids: [], id: 'a', value: true })), [404, 'Album not found'], op);
    }
    assert.deepEqual(errorOf(one(albums, { op: 'rename', name: 'X' })), [404, 'Album not found']);
    assert.deepEqual(errorOf(one(albums, { op: 'explode', slug: 'a' })), [400, 'Unknown change']);
    assert.deepEqual(errorOf(one(albums, null)), [400, 'Expected a JSON object.']);
    assert.deepEqual(errorOf(one(albums, [1])), [400, 'Expected a JSON object.']);
  });

  it('a change names its album by created too: another album under the same slug is 409 Changed elsewhere', () => {
    const albums = run({ op: 'create', name: 'Summer', photos: ['a'] });
    const old = albums[0].created;
    // Deleted, and another "Summer" made later: the same slug.
    const gone = one(albums, { op: 'delete', slug: 'summer' }).albums;
    const again = applyAlbumOp(gone, { op: 'create', name: 'Summer' }, T1).albums;
    assert.equal(again[0].slug, 'summer');
    for (const op of ['rename', 'add', 'remove', 'order', 'cover', 'public', 'delete']) {
      const r = one(again, { op, slug: 'summer', created: old, name: 'X', ids: ['a'], id: 'a', value: true });
      assert.deepEqual(errorOf(r), [409, 'Changed elsewhere'], op);
      assert.equal(r.albums, again, `${op} changed nothing`);
    }
    assert.deepEqual(errorOf(one(again, { op: 'public', slug: 'summer', created: undefined, value: true })), [409, 'Changed elsewhere'], 'none sent');
    assert.equal(albumOf(one(again, { op: 'public', slug: 'summer', value: true })).public, true, 'the right created');
  });

  it(`a change carries at most ${IDS_MAX} photo ids`, () => {
    const many = Array.from({ length: IDS_MAX + 1 }, (_, i) => `p${i}`);
    assert.deepEqual(errorOf(one([], { op: 'create', name: 'X', photos: many })), [400, 'Too many photos']);
    const albums = run({ op: 'create', name: 'A', photos: ['a'] });
    for (const op of ['add', 'remove', 'order']) assert.deepEqual(errorOf(one(albums, { op, slug: 'a', ids: many })), [400, 'Too many photos'], op);
    assert.equal(albumOf(one(albums, { op: 'add', slug: 'a', ids: many.slice(0, IDS_MAX) })).photos.length, IDS_MAX + 1);
  });

  it('create and add keep only photos the archive has now; ids already in the album stay', () => {
    const known = new Set(['a', 'b', 'c']);
    assert.deepEqual(albumOf(one([], { op: 'create', name: 'X', photos: ['a', 'ghost', 'b'] }, T1, known)).photos, ['a', 'b']);
    const albums = run({ op: 'create', name: 'A', photos: ['a', 'gone'] });
    assert.deepEqual(albumOf(one(albums, { op: 'add', slug: 'a', ids: ['ghost', 'c'] }, T1, known)).photos, ['a', 'gone', 'c'], 'gone, already there, is kept');
    assert.deepEqual(albumOf(one(albums, { op: 'order', slug: 'a', ids: ['gone', 'a'] }, T1, known)).photos, ['gone', 'a'], 'order is not filtered');
  });

  it('a refused change leaves the albums as they were', () => {
    const albums = run({ op: 'create', name: 'A', photos: ['a'] });
    const before = structuredClone(albums);
    const r = one(albums, { op: 'cover', slug: 'a', id: 'z' });
    assert.equal(r.albums, albums);
    assert.deepEqual(albums, before);
  });
});

describe('reading against the archive', () => {
  it('filters out removed ids, counts what exists, and keeps the ids in the file', () => {
    const albums = run({ op: 'create', name: 'A', photos: ['a', 'gone', 'b', 'c'] }, { op: 'cover', slug: 'a', id: 'b' });
    const [r] = resolveAlbums(albums, manifest(['a', 'b', 'c']));
    assert.deepEqual(r.photos.map((p) => p.id), ['a', 'b', 'c']);
    assert.equal(r.count, 3);
    assert.equal(r.cover?.id, 'b');
    assert.deepEqual(albums[0].photos, ['a', 'gone', 'b', 'c'], 'the removed id is still in the album');
    const [back] = resolveAlbums(albums, manifest(['a', 'b', 'c', 'gone']));
    assert.deepEqual(back.photos.map((p) => p.id), ['a', 'gone', 'b', 'c'], 'restored, it is back in its place');
  });

  it('takes a photo at random when the cover is gone or never chosen, and none when empty', () => {
    const albums = run(
      { op: 'create', name: 'Empty' },
      { op: 'create', name: 'Plain', photos: ['x', 'b', 'a'] },
      { op: 'create', name: 'Lost', photos: ['a', 'b'] },
      { op: 'cover', slug: 'lost', id: 'a' },
    );
    const [lost, plain, empty] = resolveAlbums(albums, manifest(['b']));
    assert.equal(lost.cover?.id, 'b');
    assert.equal(plain.cover?.id, 'b');
    assert.equal(empty.cover, null);
    assert.equal(empty.count, 0);

    const photos = [...'abcdefgh'];
    const [album] = run({ op: 'create', name: 'A', photos });
    const byId = photosById(manifest(photos));
    const on = (day: number) => resolveAlbum(album, byId, new Date(2026, 0, day)).cover?.id;
    assert.equal(on(1), on(1), 'the same one all day');
    assert.ok(new Set(Array.from({ length: 30 }, (_, i) => on(i + 1))).size > 4, 'another on another day');
  });

  it('the API view carries ids, the count and the cover in use', () => {
    const albums = run({ op: 'create', name: 'A', photos: ['a', 'gone', 'b'] }, { op: 'cover', slug: 'a', id: 'b' });
    const view = albumView(albums[0], photosById(manifest(['a', 'b'])));
    assert.deepEqual(view, {
      slug: 'a', name: 'A', public: false, created: T0.toISOString(), updated: T0.toISOString(),
      photos: ['a', 'b'], count: 2, cover: 'b',
    });
  });
});

describe('the file', () => {
  const place = async () => path.join(await fs.mkdtemp(path.join(os.tmpdir(), 'albums-')), 'albums.json');

  it('missing means no albums', async () => {
    assert.deepEqual(await readAlbums(await place()), { albums: [] });
  });

  it('a change is written atomically and read back', async () => {
    const file = await place();
    const made = await changeAlbums({ op: 'create', name: 'Kept', photos: ['a'] }, file, () => T0);
    assert.equal(made.status, 200);
    assert.deepEqual(await readAlbums(file), { albums: [(made as { album: Album }).album] });
    assert.deepEqual(await fs.readdir(path.dirname(file)), ['albums.json'], 'no temp file left behind');
    const refused = await changeAlbums({ op: 'rename', slug: 'nope', name: 'X' }, file);
    assert.deepEqual(refused, { status: 404, error: 'Album not found' });
  });

  it('changes arriving together all land', async () => {
    const file = await place();
    const made = await changeAlbums({ op: 'create', name: 'Busy' }, file);
    const { created } = (made as { album: Album }).album;
    await Promise.all(['a', 'b', 'c', 'd', 'e'].map((id) => changeAlbums({ op: 'add', slug: 'busy', created, ids: [id] }, file)));
    const { albums } = await readAlbums(file);
    assert.deepEqual([...albums[0].photos].sort(), ['a', 'b', 'c', 'd', 'e']);
  });

  it('a file that doesn’t parse reads as none, and a change refuses to write over it', async () => {
    const file = await place();
    await fs.writeFile(file, '{ not json');
    assert.deepEqual(await readAlbums(file), { albums: [] });
    await assert.rejects(changeAlbums({ op: 'create', name: 'X' }, file));
    assert.equal(await fs.readFile(file, 'utf8'), '{ not json');
  });

  it('asks for the archive’s photos only for create and add, and keeps to them', async () => {
    const file = await place();
    let asked = 0;
    const known = async () => { asked++; return new Set(['a', 'b']); };
    const made = await changeAlbums({ op: 'create', name: 'K', photos: ['a', 'ghost'] }, file, () => T0, known);
    const { created } = (made as { album: Album }).album;
    assert.deepEqual((made as { album: Album }).album.photos, ['a']);
    await changeAlbums({ op: 'add', slug: 'k', created, ids: ['ghost', 'b'] }, file, () => T0, known);
    await changeAlbums({ op: 'rename', slug: 'k', created, name: 'K2' }, file, () => T0, known);
    assert.equal(asked, 2);
    assert.deepEqual((await readAlbums(file)).albums[0].photos, ['a', 'b']);
  });

  it('a hand edit it would have to drop or change refuses every write, and the file stays as it is', async () => {
    const good = { slug: 'ok', name: 'Ok', photos: ['a'], public: false, created: 'c', updated: 'u' };
    const edits: [string, unknown][] = [
      ['a slug twice', { albums: [good, { ...good, name: 'Again' }] }],
      ['a bad id', { albums: [{ ...good, photos: ['a', '../b'] }] }],
      ['an id twice', { albums: [{ ...good, photos: ['a', 'a'] }] }],
      ['a bad type', { albums: [{ ...good, public: 'yes' }] }],
      ['a bad cover', { albums: [{ ...good, cover: 7 }] }],
      ['no slug', { albums: [good, { name: 'No slug', photos: [] }] }],
      ['no list', { albums: 'none' }],
    ];
    for (const [what, content] of edits) {
      const file = await place();
      const text = JSON.stringify(content);
      await fs.writeFile(file, text);
      await assert.rejects(changeAlbums({ op: 'create', name: 'X' }, file), /can't keep/, what);
      await assert.rejects(changeAlbums({ op: 'public', slug: 'ok', created: 'c', value: true }, file), /can't keep/, what);
      assert.equal(await fs.readFile(file, 'utf8'), text, `${what}: untouched`);
    }
    // A file it can keep as it is still takes changes.
    const file = await place();
    await fs.writeFile(file, JSON.stringify({ albums: [{ ...good, cover: 'a' }] }));
    assert.equal((await changeAlbums({ op: 'public', slug: 'ok', created: 'c', value: true }, file)).status, 200);
  });

  it('hand-edited entries are cleaned on read', async () => {
    const file = await place();
    await fs.writeFile(file, JSON.stringify({ albums: [
      { slug: 'ok', name: 'Ok', photos: ['a', 7, 'a', 'b'], cover: 'b', public: 'yes', created: 'c', updated: 'u' },
      { slug: 'ok', name: 'Duplicate', photos: [] },
      { name: 'No slug' },
    ] }));
    assert.deepEqual(await readAlbums(file), { albums: [
      { slug: 'ok', name: 'Ok', photos: ['a', 'b'], cover: 'b', public: false, created: 'c', updated: 'u' },
    ] });
  });
});

describe('Undo after deleting an album (#198)', () => {
  const place = async () => path.join(await fs.mkdtemp(path.join(os.tmpdir(), 'albums-undo-')), 'albums.json');
  const at = (minute: number, second = 0) => () => new Date(Date.UTC(2026, 11, 1, 10, minute, second));
  const made = async (file: string, name: string, when: () => Date, photos: string[] = []) => {
    const r = await changeAlbums({ op: 'create', name, photos }, file, when);
    assert.equal(r.status, 200);
    return (r as { album: Album }).album;
  };

  it('puts it back exactly as it was, in its place', async () => {
    const file = await place();
    await made(file, 'Old', at(0));
    const { slug, created } = await made(file, 'Middle', at(1), ['a', 'b', 'c']);
    await made(file, 'New', at(2));
    await changeAlbums({ op: 'order', slug, created, ids: ['c', 'a', 'b'] }, file, at(3));
    await changeAlbums({ op: 'cover', slug, created, id: 'b' }, file, at(3));
    await changeAlbums({ op: 'public', slug, created, value: true }, file, at(3));
    const before = await readAlbums(file);
    assert.equal((await changeAlbums({ op: 'delete', slug, created }, file, at(4))).status, 200);
    assert.deepEqual((await readAlbums(file)).albums.map((a) => a.name), ['New', 'Old'], 'gone from the list at once');
    assert.equal((await changeAlbums({ op: 'restore', slug, created }, file, at(4, 5))).status, 200);
    assert.deepEqual(await readAlbums(file), before);
    assert.equal(JSON.parse(await fs.readFile(file, 'utf8')).deleted, undefined, 'and nothing is left behind');
  });

  it('one made meanwhile under the same name gets its own address, and neither changes the other', async () => {
    const file = await place();
    const first = await made(file, 'Paris', at(0), ['a']);
    await changeAlbums({ op: 'delete', slug: first.slug, created: first.created }, file, at(1));
    const second = await made(file, 'Paris', at(1, 3), ['b']);
    assert.equal(second.slug, 'paris-2');
    assert.equal((await changeAlbums({ op: 'restore', slug: first.slug, created: first.created }, file, at(1, 6))).status, 200);
    assert.deepEqual((await readAlbums(file)).albums.map((a) => [a.slug, a.photos]), [['paris-2', ['b']], ['paris', ['a']]]);
  });

  it('it is kept two minutes, not for good', async () => {
    const file = await place();
    const a = await made(file, 'Gone', at(0));
    await changeAlbums({ op: 'delete', slug: a.slug, created: a.created }, file, at(1));
    assert.equal((await changeAlbums({ op: 'restore', slug: a.slug, created: a.created }, file, at(5))).status, 404);
    assert.equal((await made(file, 'Gone', at(5))).slug, 'gone', 'its address is free again');
    assert.equal(JSON.parse(await fs.readFile(file, 'utf8')).deleted, undefined);
  });

  it('a restore nobody deleted, or a second one, is not found', async () => {
    const file = await place();
    const a = await made(file, 'Here', at(0));
    assert.equal((await changeAlbums({ op: 'restore', slug: a.slug, created: a.created }, file, at(0))).status, 404);
    await changeAlbums({ op: 'delete', slug: a.slug, created: a.created }, file, at(1));
    await changeAlbums({ op: 'restore', slug: a.slug, created: a.created }, file, at(1));
    assert.equal((await changeAlbums({ op: 'restore', slug: a.slug, created: a.created }, file, at(1))).status, 404);
  });
});
