import { test } from 'node:test';
import assert from 'node:assert/strict';

import { RAW_EXTENSIONS, isRawFilename, pairRaws } from './raw-formats.ts';

// Issue #122: the lists each entry point kept before there was one. Every
// extension any of them refused or decoded as RAW is still RAW everywhere.
const OLD_LISTS: Record<string, string[]> = {
  'match/decode.ts': ['arw', 'srf', 'sr2', 'axr', 'cr2', 'cr3', 'crw', 'nef', 'nrw', 'nefx', 'raf', 'orf', 'rw2', 'pef', 'dng', 'erf', 'dcr', 'mrw', 'mos', 'rwl', 'iiq', 'srw', '3fr', 'fff', 'dxo', 'raw'],
  'match/browser/analyse.ts': ['arw', 'srf', 'sr2', 'cr2', 'cr3', 'crw', 'nef', 'nrw', 'raf', 'orf', 'rw2', 'pef', 'dng', 'erf', 'dcr', 'mrw', 'mos', 'rwl', 'iiq', 'srw', '3fr', 'fff'],
  'ingest-batch.ts, inbox.ts, upload.astro, api/inspiration/add.ts': ['cr2', 'cr3', 'nef', 'arw', 'dng', 'raf', 'orf', 'rw2', 'pef', 'srw', 'x3f'],
};

test('the shared RAW list holds every extension each old list had', () => {
  for (const [where, list] of Object.entries(OLD_LISTS)) {
    for (const ext of list) {
      assert.ok(RAW_EXTENSIONS.includes(ext), `${ext} (from ${where}) is missing`);
      assert.ok(isRawFilename(`DSC01234.${ext}`), `${ext} (from ${where}) isn’t read as RAW`);
    }
  }
});

test('isRawFilename: any case, only the last extension, paths allowed', () => {
  assert.equal(isRawFilename('DSC01234.ARW'), true);
  assert.equal(isRawFilename('IMG_1.Cr3'), true);
  assert.equal(isRawFilename('/Users/me/shoot/DSC01234.nef'), true);
  assert.equal(isRawFilename('C:\\shoot\\DSC01234.raf'), true);
  assert.equal(isRawFilename('DSC01234.arw.jpg'), false);
  assert.equal(isRawFilename('photo.jpg'), false);
  assert.equal(isRawFilename('photo.tiff'), false);
  assert.equal(isRawFilename('arw'), false);
  assert.equal(isRawFilename('.arw'), false);
  assert.equal(isRawFilename(''), false);
});

test('the list is lower case with no dots or repeats', () => {
  for (const ext of RAW_EXTENSIONS) assert.match(ext, /^[a-z0-9]+$/);
  assert.equal(new Set(RAW_EXTENSIONS).size, RAW_EXTENSIONS.length);
});

// U3: a RAW and its JPEG are one photo.
test('pairRaws: a RAW belongs to the picture of the same stem in the batch, any case', () => {
  assert.deepEqual(
    pairRaws(['DSC01234.ARW', 'dsc01234.jpg', 'DSC05555.nef', 'IMG_1.HEIC', 'img_1.cr3'], []),
    ['dsc01234', undefined, undefined, undefined, 'IMG_1'],
  );
});

test('pairRaws: else a photo already in the archive, by its stem', () => {
  assert.deepEqual(pairRaws(['dsc01234.arw', 'DSC09999.ARW'], new Set(['DSC01234', 'IMG_2'])), ['DSC01234', undefined]);
  // The batch's own picture is named before the archive's.
  assert.deepEqual(pairRaws(['DSC01234.ARW', 'DSC01234.tif'], ['dsc01234']), ['DSC01234', undefined]);
});

test('pairRaws: two RAWs, a clip or a text file of the same stem are no partner', () => {
  assert.deepEqual(pairRaws(['DSC01234.ARW', 'DSC01234.DNG'], []), [undefined, undefined]);
  assert.deepEqual(pairRaws(['C0001.ARW', 'C0001.MP4', 'C0001.txt'], []), [undefined, undefined, undefined]);
  assert.deepEqual(pairRaws(['/shoot/DSC01234.ARW', 'other/DSC01234.JPG'], []), ['DSC01234', undefined]);
  assert.deepEqual(pairRaws([], ['DSC01234']), []);
});

test('pairRaws: names pair as the archive saves them, accents folded and spaces as -', () => {
  assert.deepEqual(pairRaws(['café été 1.ARW', 'Mon Photo.NEF'], ['cafe-ete-1']), ['cafe-ete-1', undefined]);
  assert.deepEqual(pairRaws(['Mon Photo.NEF', 'mon photo.jpg'], []), ['mon photo', undefined]);
});
