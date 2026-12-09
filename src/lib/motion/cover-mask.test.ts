import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

// A private data root: paths.ts reads COLOUR_ARCHIVE_DATA when it loads, so this
// comes before the imports.
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'cover-mask-'));
process.env.COLOUR_ARCHIVE_DATA = root;
const { maskRecord, maskSource, makeCoverMask } = await import('./cover-mask.ts');
const { setCoverMask, readStore, removePhoto } = await import('../manifest.ts');
const { IMG_DIR, STORE_PATH } = await import('../paths.ts');
type Photo = import('../types.ts').Photo;

after(() => fs.rm(root, { recursive: true, force: true }));

const photo = (id: string, extra: Partial<Photo> = {}): Photo => ({
  id, filename: `${id}.jpg`, ext: '.jpg', width: 4000, height: 3000, bytes: 1,
  oklch: { L: 0.5, C: 0.1, H: 30 }, autoChapter: 'red', chapter: 'red', placeholder: '',
  derivatives: [
    { width: 640, avif: `/img/${id}-640.avif` },
    { width: 2000, avif: `/img/${id}-2000.avif` },
    { width: 1280, avif: `/img/${id}-1280.avif` },
  ],
  exif: {}, addedAt: '2026-12-08T00:00:00.000Z', ...extra,
} as Photo);

async function seed(photos: Photo[]) {
  await fs.mkdir(path.dirname(STORE_PATH), { recursive: true });
  await fs.writeFile(STORE_PATH, JSON.stringify(photos));
}
const stored = async (id: string) => (await readStore()).find((p) => p.id === id);

test('a subject worth cutting is kept as its PNG; anything else as null', () => {
  assert.deepEqual(maskRecord('aaaaaaaaaaaaaaaa', { frames: 1, subject: 1, coverage: 0.035 }, 1280, 854),
    { png: '/img/aaaaaaaaaaaaaaaa-cover-mask.png', width: 1280, height: 854 });
  assert.equal(maskRecord('aaaaaaaaaaaaaaaa', { frames: 1, subject: 0, coverage: 0 }, 1280, 854), null, 'no subject');
  assert.equal(maskRecord('aaaaaaaaaaaaaaaa', { frames: 1, subject: 1, coverage: 0.8 }, 1280, 854), null, 'a facade');
});

test('the mask is lifted from the widest derivative, as the page shows it', () => {
  assert.equal(maskSource(photo('aaaaaaaaaaaaaaaa')), path.join(IMG_DIR, 'aaaaaaaaaaaaaaaa-2000.avif'));
  assert.equal(maskSource({ derivatives: [] }), null);
});

test('the store keeps a mask, or null for none, on a still only', async () => {
  const moving = photo('bbbbbbbbbbbbbbbb', { motion: { loops: [{ width: 640, mp4: '/img/b-loop.mp4' }], duration: 2 } });
  await seed([photo('aaaaaaaaaaaaaaaa'), moving]);
  assert.equal((await stored('aaaaaaaaaaaaaaaa'))?.coverMask, undefined, 'absent: not checked yet');
  assert.equal(await setCoverMask('aaaaaaaaaaaaaaaa', null), true);
  assert.equal((await stored('aaaaaaaaaaaaaaaa'))?.coverMask, null, 'null: checked, nothing worth cutting');
  const mask = { png: '/img/aaaaaaaaaaaaaaaa-cover-mask.png', width: 1280, height: 960 };
  assert.equal(await setCoverMask('aaaaaaaaaaaaaaaa', mask), true);
  assert.deepEqual((await stored('aaaaaaaaaaaaaaaa'))?.coverMask, mask);
  assert.equal(await setCoverMask('bbbbbbbbbbbbbbbb', mask), false, 'a moving photo has its cover video');
  assert.equal((await stored('bbbbbbbbbbbbbbbb'))?.coverMask, undefined);
  assert.equal(await setCoverMask('cccccccccccccccc', null), false, 'not in the archive');
});

test('a checked still is answered from the store, never lifted again', async () => {
  const mask = { png: '/img/aaaaaaaaaaaaaaaa-cover-mask.png', width: 1280, height: 960 };
  await seed([
    photo('aaaaaaaaaaaaaaaa', { coverMask: mask }),
    photo('dddddddddddddddd', { coverMask: null }),
    photo('bbbbbbbbbbbbbbbb', { motion: { loops: [{ width: 640, mp4: '/img/b-loop.mp4' }], duration: 2 } }),
  ]);
  // A helper that would fail if it ran.
  process.env.COVER_HELPER = path.join(root, 'no-such-helper');
  assert.deepEqual(await makeCoverMask('aaaaaaaaaaaaaaaa'), { status: 'ok', mask });
  assert.deepEqual(await makeCoverMask('dddddddddddddddd'), { status: 'ok', mask: null });
  assert.deepEqual(await makeCoverMask('bbbbbbbbbbbbbbbb'), { status: 'moving' });
  assert.deepEqual(await makeCoverMask('cccccccccccccccc'), { status: 'missing' });
  delete process.env.COVER_HELPER;
});

test('the mask goes with the photo', async () => {
  const mask = { png: '/img/aaaaaaaaaaaaaaaa-cover-mask.png', width: 1280, height: 960 };
  await seed([photo('aaaaaaaaaaaaaaaa', { coverMask: mask })]);
  await fs.mkdir(IMG_DIR, { recursive: true });
  const png = path.join(IMG_DIR, 'aaaaaaaaaaaaaaaa-cover-mask.png');
  await fs.writeFile(png, 'png');
  assert.equal((await removePhoto('aaaaaaaaaaaaaaaa')).removed, true);
  await assert.rejects(fs.access(png));
});
