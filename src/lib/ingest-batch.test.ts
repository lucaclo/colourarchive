import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import type { Photo } from './types';

// A private data root, so originals never land in the repo's photos/.
// paths.ts fixes PHOTOS_DIR when it loads, so this comes before the imports.
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ingest-batch-'));
process.env.COLOUR_ARCHIVE_DATA = root;
const { ingestBatch, plainReason, sizeNote, nearDuplicateNote, photoStem, MAX_UPLOAD_BYTES, RAW_MESSAGE } = await import('./ingest-batch');
const { POST: inspirationPost } = await import('../pages/api/inspiration/add');
const { fixtureDng } = await import('./raw-fixture');
const { POST: uploadPost } = await import('../pages/api/upload');
const { slugName, hashBuffer } = await import('./ingest');
const { INSPIRATION_DIR, PHOTOS_DIR, STORE_PATH } = await import('./paths');

after(() => fs.rm(root, { recursive: true, force: true }));

const originals = async () => (await fs.readdir(PHOTOS_DIR)).filter((n) => !n.startsWith('.')).sort();
// The error sharp gives for these bytes (an empty buffer throws in its constructor).
const sharpError = async (buf: Buffer): Promise<unknown> => {
  try {
    await sharp(buf, { failOn: 'none' }).metadata();
    return null;
  } catch (e) {
    return e;
  }
};

test('a file that fails to decode leaves no original behind, and says why in plain words', async () => {
  const results = await ingestBatch([
    { name: 'notes.jpg', read: async () => Buffer.from('not a picture at all') },
    { name: 'zero.jpg', read: async () => Buffer.alloc(0) },
  ]);
  assert.deepEqual(results.map((r) => [r.status, r.error]), [
    ['error', 'Not a picture we can read'],
    ['error', 'Empty file'],
  ]);
  assert.deepEqual(await originals(), []);
});

test('an original that was already on disk is never removed when the import fails', async () => {
  const buf = Buffer.from('an earlier copy, still not a picture');
  const name = `kept.${hashBuffer(buf)}.jpg`;
  await fs.mkdir(PHOTOS_DIR, { recursive: true });
  await fs.writeFile(path.join(PHOTOS_DIR, name), buf);
  const [r] = await ingestBatch([{ name: 'kept.jpg', read: async () => buf }]);
  assert.equal(r.status, 'error');
  assert.deepEqual(await originals(), [name]);
});

test('plainReason: the image library’s words, put plainly', async () => {
  assert.equal(plainReason(await sharpError(Buffer.from('hello'))), 'Not a picture we can read');
  assert.equal(plainReason(await sharpError(Buffer.alloc(0))), 'Empty file');
  assert.equal(plainReason(new Error('EACCES: permission denied')), 'Couldn’t add this one');
});

test('slugName: accents fold instead of being dropped; plain names are unchanged', () => {
  assert.equal(slugName('café été'), 'cafe-ete');
  assert.equal(slugName('DSC06420-2'), 'DSC06420-2');
  assert.equal(slugName('IMG_4414'), 'IMG_4414');
  assert.equal(slugName('my photo (1)'), 'my-photo-1-');
});

test('sizeNote: a 30 × 30 picture is noted with its real size; ordinary ones are not', async () => {
  const tiny = await sharp({ create: { width: 30, height: 30, channels: 3, background: '#c33' } }).jpeg().toBuffer();
  const meta = await sharp(tiny).metadata();
  assert.equal(sizeNote(meta.width!, meta.height!), 'Very small (30 × 30)');
  assert.equal(sizeNote(200, 30), undefined);
  assert.equal(sizeNote(6000, 4000), undefined);
});

// Issue #113: past the ceiling a file is refused before a byte of it is read.
test('a file over 250 MB is refused unread; one at the ceiling is read', async () => {
  const reads: string[] = [];
  const read = (name: string) => async () => { reads.push(name); return Buffer.from('not a picture'); };
  const [big, edge] = await ingestBatch([
    { name: 'clip.tif', size: MAX_UPLOAD_BYTES + 1, read: read('clip.tif') },
    { name: 'edge.tif', size: MAX_UPLOAD_BYTES, read: read('edge.tif') },
  ]);
  assert.deepEqual([big.status, big.error], ['unsupported', 'Too big: over 250 MB']);
  assert.equal(edge.status, 'error');
  assert.deepEqual(reads, ['edge.tif']);
});

test('the upload endpoint answers 413 to a body over the ceiling without parsing it', async () => {
  let parsed = false;
  const request = {
    headers: new Headers({ 'content-length': String(MAX_UPLOAD_BYTES + 1_000_000) }),
    formData: async () => { parsed = true; return new FormData(); },
  };
  const res = await uploadPost({ request } as never);
  assert.equal(res.status, 413);
  assert.deepEqual(await res.json(), { ok: false, error: 'Too big: over 250 MB' });
  assert.equal(parsed, false);
});

// Issue #111: a new arrival held against the archive with duplicates.ts's test.
const shot = (id: string, filename: string, embedding?: number[], capturedAt?: string): Photo =>
  ({ id, filename, embedding, exif: { capturedAt } } as unknown as Photo);
const unit = (deg: number) => [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];

test('nearDuplicateNote names the closest archive photo that is the same shot', () => {
  const arrival = shot('aaaa000011112222', 'IMG_2001.aaaa000011112222.jpg', unit(0));
  const archive = [
    shot('bbbb000011112222', 'IMG_1001.bbbb000011112222.jpg', unit(30)), // close enough
    shot('cccc000011112222', 'IMG_1002.cccc000011112222.jpg', unit(8)), // closer still
    shot('dddd000011112222', 'IMG_1003.dddd000011112222.jpg', unit(80)), // another picture
    shot('eeee000011112222', 'IMG_1004.eeee000011112222.jpg'), // never measured
  ];
  assert.equal(nearDuplicateNote(arrival, archive), 'Near duplicate of IMG_1002');
});

test('nearDuplicateNote: nothing alike, a different session, or no embedding is no note', () => {
  const arrival = shot('aaaa000011112222', 'a.aaaa000011112222.jpg', unit(0), '2026-08-16T19:47:00Z');
  assert.equal(nearDuplicateNote(arrival, [shot('b', 'b.b.jpg', unit(80))]), undefined);
  // Close in the embedding but shot hours apart: a revisit, not a duplicate.
  assert.equal(nearDuplicateNote(arrival, [shot('c', 'c.c.jpg', unit(5), '2026-08-16T23:47:00Z')]), undefined);
  assert.equal(nearDuplicateNote(shot('d', 'd.d.jpg'), [shot('e', 'e.e.jpg', unit(0))]), undefined);
  assert.equal(nearDuplicateNote(arrival, []), undefined);
});

test('photoStem: the name as given, without the hash or the extension', () => {
  assert.equal(photoStem({ id: 'b4490759aa4afe19', filename: 'DSC06160.b4490759aa4afe19.jpg' }), 'DSC06160');
  assert.equal(photoStem({ id: 'b4490759aa4afe19', filename: 'my-photo-1-.b4490759aa4afe19.tiff' }), 'my-photo-1-');
});

// U3: a skipped duplicate names the photo it is the same as.
test('a file already in the archive under another name is skipped, naming that photo', async () => {
  const buf = Buffer.from('the same bytes, exported again');
  const id = hashBuffer(buf);
  await fs.mkdir(path.dirname(STORE_PATH), { recursive: true });
  await fs.writeFile(STORE_PATH, JSON.stringify([{ id, filename: `DSC01234.${id}.jpg` }]));
  const before = await originals();
  const [r] = await ingestBatch([{ name: 'Holiday export 3.jpg', read: async () => buf }]);
  assert.deepEqual([r.status, r.id, r.match], ['skipped', id, 'DSC01234']);
  assert.deepEqual(await originals(), before, 'no second original saved');
  await fs.writeFile(STORE_PATH, '[]');
});

test('two copies in one batch: the second is skipped, naming the first as it will be saved', async () => {
  const buf = Buffer.from('one picture, chosen twice');
  const [first, second] = await ingestBatch([
    { name: 'café 1.jpg', read: async () => buf },
    { name: 'DSC07777 copy.jpg', read: async () => buf },
  ]);
  // Not a picture, so the first fails to decode; the second never got that far.
  assert.equal(first.status, 'error');
  assert.deepEqual([second.status, second.match], ['skipped', 'cafe-1']);
});

test('a RAW under a picture’s name is refused as a RAW, not added at its 160 px thumbnail', async () => {
  // A GR IV DNG came named "….jpeg"; sharp alone reads its thumbnail.
  const before = await originals();
  const [r] = await ingestBatch([{ name: '1797971102000_R0002464.jpeg', read: async () => fixtureDng(600, 400) }]);
  assert.deepEqual([r.status, r.error], ['unsupported', RAW_MESSAGE]);
  assert.deepEqual(await originals(), before, 'no original saved');
});

test('the inspiration board refuses a RAW under a picture’s name too', async () => {
  const listed = () => fs.readdir(INSPIRATION_DIR).catch(() => [] as string[]);
  const before = await listed();
  const form = new FormData();
  form.append('images', new File([new Uint8Array(fixtureDng(600, 400))], '1797971102000_R0002464.jpeg', { type: 'image/jpeg' }));
  const res = await inspirationPost({ request: new Request('https://localhost/api/inspiration/add', { method: 'POST', body: form }) } as Parameters<typeof inspirationPost>[0]);
  const body = (await res.json()) as { ok: boolean; added: number; results: { status: string; error?: string }[] };
  assert.deepEqual([body.ok, body.added, body.results.map((r) => [r.status, r.error])], [true, 0, [['unsupported', 'Camera RAW isn’t supported. Export a JPEG first.']]]);
  assert.deepEqual(await listed(), before, 'nothing added to the board');
});
