import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';

// A private data root: paths.ts reads COLOUR_ARCHIVE_DATA when it loads, so this
// comes before the imports.
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'opener-figures-'));
process.env.COLOUR_ARCHIVE_DATA = root;
const { pickFigure, trimBox, clearSubject, largestPiece, tightenEdges, scaleBox, openerFigureOf, readOpenerFigures, updateOpenerFigures, makeFigure, pickOpenerFigure, walkSignature } =
  await import('./opener-figures.ts');
const { rebuild, readStore, removePhoto, setFigure } = await import('./manifest.ts');
const { auditPhotos } = await import('./derivatives.ts');
const { IMG_DIR, STORE_PATH, OPENER_FIGURES_PATH } = await import('./paths.ts');
type Photo = import('./types.ts').Photo;

after(() => fs.rm(root, { recursive: true, force: true }));

const mask = (id: string) => ({ png: `/img/${id}-cover-mask.png`, width: 200, height: 150 });
const moving = { loops: [{ width: 640, mp4: '/img/m-loop.mp4' }], duration: 2 };

test('the pick rule: Luca’s pick wins, else the first still with a subject', () => {
  const photos = [
    { id: 'a', coverMask: null },
    { id: 'm', motion: moving, coverMask: undefined },
    { id: 'b', coverMask: mask('b') },
    { id: 'c', coverMask: mask('c') },
  ];
  assert.deepEqual(pickFigure(photos), { kind: 'figure', id: 'b', picked: false }, 'no subject and a moving photo passed over');
  assert.deepEqual(pickFigure(photos, 'c'), { kind: 'figure', id: 'c', picked: true }, 'the pick wins');
  assert.deepEqual(pickFigure(photos, 'a'), { kind: 'figure', id: 'b', picked: false }, 'a pick with no subject can’t be a figure');
  assert.deepEqual(pickFigure(photos, 'm'), { kind: 'figure', id: 'b', picked: false }, 'nor a moving one');
  assert.deepEqual(pickFigure(photos, 'gone'), { kind: 'figure', id: 'b', picked: false }, 'nor one not in the chapter');
});

test('masks are asked for in order, only as far as the first subject', () => {
  const photos = [{ id: 'a', coverMask: null }, { id: 'b' }, { id: 'c', coverMask: mask('c') }];
  assert.deepEqual(pickFigure(photos), { kind: 'ask', id: 'b' });
  assert.deepEqual(pickFigure(photos, 'c'), { kind: 'figure', id: 'c', picked: true }, 'a pick with a mask needs no walk');
  assert.deepEqual(pickFigure([{ id: 'a', coverMask: mask('a') }, { id: 'b' }], 'b'), { kind: 'ask', id: 'b' }, 'a pick not checked yet is asked first');
  assert.deepEqual(pickFigure(photos, null, new Set(['b'])), { kind: 'figure', id: 'c', picked: false }, 'one that failed is passed over');
});

test('no still with a subject: the plain opener', () => {
  assert.deepEqual(pickFigure([{ id: 'a', coverMask: null }, { id: 'm', motion: moving }]), { kind: 'none' });
  assert.deepEqual(pickFigure([]), { kind: 'none' });
});

test('the trim box: the subject, grown by the margin, inside the frame', () => {
  const w = 100, h = 80;
  const alpha = new Uint8Array(w * h);
  for (let y = 20; y < 60; y++) for (let x = 30; x < 50; x++) alpha[y * w + x] = 255;
  alpha[5 * w + 5] = 10; // the mask's soft fringe
  // 40 px tall box: a margin of 4% is 2 px each way.
  assert.deepEqual(trimBox(alpha, w, h), { left: 28, top: 18, width: 24, height: 44 });
  assert.deepEqual(trimBox(alpha, w, h, { margin: 0 }), { left: 30, top: 20, width: 20, height: 40 });
  // At the frame's edge it stops there.
  assert.deepEqual(trimBox(alpha, w, h, { margin: 1 }), { left: 0, top: 0, width: 90, height: 80 });
  assert.equal(trimBox(new Uint8Array(w * h), w, h), null, 'nothing there');
});

test('a clear subject: one piece, whole but for its foot, tall enough, standing', () => {
  const w = 200, h = 150;
  const plane = (...boxes: [number, number, number, number][]) => {
    const a = new Uint8Array(w * h);
    for (const [x0, y0, x1, y1] of boxes) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) a[y * w + x] = 255;
    return a;
  };
  const person = plane([80, 40, 120, 150]); // stands on the foot of the picture
  assert.equal(clearSubject(person, w, h, 1000), true);
  assert.equal(clearSubject(person, w, h, 600), false, '440 px tall in a 600 px photo: soft when drawn');
  assert.equal(clearSubject(plane([0, 40, 40, 150]), w, h, 1000), false, 'cut by the left edge');
  assert.equal(clearSubject(plane([160, 40, 200, 150]), w, h, 1000), false, 'cut by the right edge');
  assert.equal(clearSubject(plane([80, 0, 120, 150]), w, h, 1000), false, 'cut by the top');
  assert.equal(clearSubject(plane([20, 100, 180, 150]), w, h, 4000), false, 'lying, not standing');
  const two = plane([30, 40, 70, 150], [130, 40, 170, 150]);
  assert.equal(largestPiece(two, w, h), 0.5);
  assert.equal(clearSubject(two, w, h, 1000), false, 'two subjects');
  assert.equal(largestPiece(plane([80, 40, 120, 150], [10, 10, 12, 12]), w, h) > 0.95, true, 'a speck doesn’t count against it');
});

test('the edge is taken in: no pale fringe, edge pixels the subject’s own colour', () => {
  // A red 12 × 12 subject, its outer ring half clear and white (the beach behind it).
  const w = 16, h = 16;
  const rgba = new Uint8Array(w * h * 4);
  for (let y = 2; y < 14; y++) for (let x = 2; x < 14; x++) {
    const i = (y * w + x) * 4;
    const ring = y === 2 || y === 13 || x === 2 || x === 13;
    rgba.set(ring ? [255, 255, 255, 128] : [200, 20, 20, 255], i);
  }
  const out = tightenEdges(rgba, w, h);
  const at = (x: number, y: number) => [...out.slice((y * w + x) * 4, (y * w + x) * 4 + 4)];
  assert.equal(at(2, 2)[3], 0, 'the fringe is gone');
  assert.equal(at(8, 3)[3], 0, "and the pixel inside it, 2 px in all");
  assert.deepEqual(at(8, 8), [200, 20, 20, 255], 'the inside untouched');
  const edge = at(4, 8);
  assert.ok(edge[3] > 0 && edge[3] < 255, `the new edge is still soft (${edge[3]})`);
  assert.deepEqual(edge.slice(0, 3), [200, 20, 20], 'and red, not pink');
  for (let i = 0; i < w * h; i++) if (out[i * 4 + 3] > 0) assert.notDeepEqual([...out.slice(i * 4, i * 4 + 3)], [255, 255, 255], 'no white left');
  assert.deepEqual([...rgba.slice((2 * w + 2) * 4, (2 * w + 2) * 4 + 4)], [255, 255, 255, 128], 'a new buffer: the one given is kept');
  // At the picture's foot the edge isn't taken in (the subject stands on it).
  const foot = new Uint8Array(4 * 4 * 4).fill(255);
  assert.equal(tightenEdges(foot, 4, 4)[(3 * 4 + 1) * 4 + 3], 255);
});

test('a box moves from the mask to the photo it was lifted from', () => {
  assert.deepEqual(scaleBox({ left: 28, top: 18, width: 24, height: 44 }, { width: 100, height: 80 }, { width: 400, height: 320 }),
    { left: 112, top: 72, width: 96, height: 176 });
  assert.deepEqual(scaleBox({ left: 90, top: 70, width: 10, height: 10 }, { width: 100, height: 80 }, { width: 333, height: 267 }),
    { left: 299, top: 233, width: 34, height: 34 }, 'never past the photo’s edge');
});

const photo = (id: string, chapter: string, extra: Partial<Photo> = {}): Photo => ({
  id, filename: `${id}.jpg`, ext: '.jpg', width: 400, height: 300, bytes: 1,
  oklch: { L: 0.5, C: 0.1, H: 30 }, autoChapter: chapter, chapter, placeholder: '',
  derivatives: [{ width: 400, avif: `/img/${id}-400.avif` }],
  exif: {}, addedAt: '2026-12-08T00:00:00.000Z', ...extra,
} as Photo);

async function seed(photos: Photo[]) {
  await fs.mkdir(path.dirname(STORE_PATH), { recursive: true });
  await fs.writeFile(STORE_PATH, JSON.stringify(photos));
  await rebuild();
}

/** A 400 × 300 photo and a 200 × 150 mask whose subject is the box 80,40 → 120,100 (mask px). */
async function pictures(id: string) {
  await fs.mkdir(IMG_DIR, { recursive: true });
  await sharp({ create: { width: 400, height: 300, channels: 3, background: { r: 200, g: 40, b: 40 } } })
    .avif().toFile(path.join(IMG_DIR, `${id}-400.avif`));
  const alpha = Buffer.alloc(200 * 150);
  for (let y = 40; y < 100; y++) for (let x = 80; x < 120; x++) alpha[y * 200 + x] = 255;
  await sharp({ create: { width: 200, height: 150, channels: 3, background: '#fff' } })
    .joinChannel(alpha, { raw: { width: 200, height: 150, channels: 1 } })
    .png().toFile(path.join(IMG_DIR, `${id}-cover-mask.png`));
}

test('a figure: the photo cut to its subject, trimmed, transparent round it', async () => {
  const id = 'aaaaaaaaaaaaaaaa';
  await pictures(id);
  await seed([photo(id, 'red', { coverMask: mask(id) })]);
  const made = await makeFigure(id);
  // 60 mask px tall: 2 px of margin (4% of 60, rounded) each way, then twice over to the photo.
  assert.deepEqual(made, { status: 'ok', figure: { avif: `/img/${id}-figure.avif`, width: 88, height: 128 } });
  const { data, info } = await sharp(path.join(IMG_DIR, `${id}-figure.avif`)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.equal(info.channels, 4);
  const at = (x: number, y: number) => data[(y * info.width + x) * 4 + 3];
  assert.ok(at(44, 64) > 240, 'the subject is there');
  assert.ok(at(1, 1) < 16, 'the margin round it is clear');
  assert.deepEqual((await readStore())[0].figure, { avif: `/img/${id}-figure.avif`, width: 88, height: 128 });
  const again = await makeFigure(id);
  assert.equal(again.status, 'ok', 'made once, then answered from the store');
});

test('no figure for a still with no subject, or a moving photo', async () => {
  await seed([photo('bbbbbbbbbbbbbbbb', 'red', { coverMask: null }), photo('cccccccccccccccc', 'red', { motion: moving })]);
  assert.deepEqual(await makeFigure('bbbbbbbbbbbbbbbb'), { status: 'none' });
  assert.deepEqual(await makeFigure('cccccccccccccccc'), { status: 'moving' });
  assert.deepEqual(await makeFigure('dddddddddddddddd'), { status: 'missing' });
  assert.equal(await setFigure('bbbbbbbbbbbbbbbb', { avif: '/img/x.avif', width: 1, height: 1 }), false, 'only on a photo with a subject');
});

test('the figure is the photo’s own: owned while it’s there, gone with it', async () => {
  const id = 'aaaaaaaaaaaaaaaa';
  const figure = { avif: `/img/${id}-figure.avif`, width: 88, height: 128 };
  const p = photo(id, 'red', { coverMask: mask(id), figure });
  const files = [`${id}-400.avif`, `${id}-cover-mask.png`, `${id}-figure.avif`];
  assert.deepEqual(auditPhotos([p], files).orphans, []);
  assert.deepEqual(auditPhotos([p], files.slice(0, 2)).missing, [], 'never missing: made again');
  assert.deepEqual(auditPhotos([{ ...p, figure: undefined }], files).orphans, [`${id}-figure.avif`]);

  await pictures(id);
  await seed([photo(id, 'red', { coverMask: mask(id) })]);
  assert.equal((await makeFigure(id)).status, 'ok');
  await fs.mkdir(path.join(root, 'Photos'), { recursive: true });
  const { removed } = await removePhoto(id);
  assert.equal(removed, true);
  await assert.rejects(fs.access(path.join(IMG_DIR, `${id}-figure.avif`)), 'its figure went with it');
});

test('the opener shows a made figure: the pick’s, else the one found, else none', () => {
  const fig = (id: string) => ({ avif: `/img/${id}-figure.avif`, width: 300, height: 600 });
  const chapter = {
    key: 'red',
    photos: [
      photo('aaaaaaaaaaaaaaaa', 'red', { coverMask: mask('a'), figure: fig('aaaaaaaaaaaaaaaa') }),
      photo('bbbbbbbbbbbbbbbb', 'red', { coverMask: mask('b'), figure: fig('bbbbbbbbbbbbbbbb') }),
      photo('cccccccccccccccc', 'red', { coverMask: mask('c') }), // not made yet
    ],
  };
  const shows = (picks: Record<string, string>, found: Record<string, string | null>) => openerFigureOf(chapter, { picks, found });
  assert.deepEqual(shows({ red: 'bbbbbbbbbbbbbbbb' }, { red: 'aaaaaaaaaaaaaaaa' }),
    { id: 'bbbbbbbbbbbbbbbb', src: '/img/bbbbbbbbbbbbbbbb-figure.avif', width: 300, height: 600, picked: true });
  assert.equal(shows({}, { red: 'aaaaaaaaaaaaaaaa' })?.id, 'aaaaaaaaaaaaaaaa');
  assert.equal(shows({ red: 'cccccccccccccccc' }, { red: 'aaaaaaaaaaaaaaaa' })?.id, 'aaaaaaaaaaaaaaaa', 'a pick with no figure yet');
  assert.equal(shows({ red: 'zzzzzzzzzzzzzzzz' }, { red: 'aaaaaaaaaaaaaaaa' })?.picked, false, 'a pick that left the chapter');
  assert.equal(shows({}, { red: null }), null, 'none found: the plain opener');
  assert.equal(shows({}, {}), null, 'not walked yet: the plain opener');
});

test('the choice is kept privately, and a pick can be given back', async () => {
  const id = 'aaaaaaaaaaaaaaaa';
  await pictures(id);
  await pictures('bbbbbbbbbbbbbbbb');
  await seed([photo(id, 'red', { coverMask: mask(id) }), photo('bbbbbbbbbbbbbbbb', 'red', { coverMask: mask('bbbbbbbbbbbbbbbb') })]);
  assert.equal((await makeFigure(id)).status, 'ok');
  await updateOpenerFigures(() => ({ picks: {}, found: { red: id } }));
  const picked = await pickOpenerFigure('bbbbbbbbbbbbbbbb', true);
  assert.equal(picked.status, 'ok');
  assert.equal(picked.status === 'ok' && picked.figure?.id, 'bbbbbbbbbbbbbbbb');
  assert.deepEqual(await readOpenerFigures(), { picks: { red: 'bbbbbbbbbbbbbbbb' }, found: { red: id } });
  assert.match(OPENER_FIGURES_PATH, /\.archive\/opener-figures\.json$/);
  const back = await pickOpenerFigure('bbbbbbbbbbbbbbbb', false);
  assert.equal(back.status === 'ok' && back.figure?.id, id, 'the one found again');
  assert.deepEqual((await readOpenerFigures()).picks, {});
  await fs.writeFile(OPENER_FIGURES_PATH, '{"picks":{"red":7},"found":{"teal":null}}');
  assert.deepEqual(await readOpenerFigures(), { picks: {}, found: { teal: null } }, 'anything else in the file is ignored');
});

test('the walk runs again only when the order of photos changes', () => {
  const m = (ids: string[]) => ({ chapters: [{ key: 'red', photos: ids.map((id) => photo(id, 'red')) }] }) as Parameters<typeof walkSignature>[0];
  assert.equal(walkSignature(m(['a', 'b'])), walkSignature(m(['a', 'b'])));
  assert.notEqual(walkSignature(m(['a', 'b'])), walkSignature(m(['b', 'a'])));
});
