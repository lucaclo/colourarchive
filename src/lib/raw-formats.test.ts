import { test } from 'node:test';
import assert from 'node:assert/strict';

import sharp from 'sharp';
import { RAW_EXTENSIONS, isRawBytes, isRawFilename, pairRaws, rawExtension, rawKind } from './raw-formats.ts';
import { fixtureDng, tiffIfd0 } from './raw-fixture.ts';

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

test('rawKind: a RAW whatever its name says, by its bytes', () => {
  assert.equal(rawKind(fixtureDng(60, 40)), 'dng', 'a DNG, as a camera lays one out');
  assert.equal(rawKind(tiffIfd0([[50706, 4, 0x01040000]])), 'dng', 'DNGVersion');
  assert.equal(rawKind(tiffIfd0([[254, 4, 1], [271, 2, 'SONY']])), 'arw', 'a reduced-resolution first page, by its make');
  assert.equal(rawKind(tiffIfd0([[254, 4, 1], [271, 2, 'NIKON CORPORATION']])), 'nef');
  assert.equal(rawKind(tiffIfd0([[254, 4, 1], [271, 2, 'RICOH IMAGING COMPANY, LTD.']])), 'pef');
  assert.equal(rawKind(tiffIfd0([[254, 4, 1]])), 'raw', 'no make');
  assert.equal(rawKind(tiffIfd0([[254, 3, 1], [271, 2, 'SONY']], false)), 'arw', 'big-endian, a SHORT');
  const cr2 = Buffer.concat([tiffIfd0([]).subarray(0, 8), Buffer.from('CR\x02\0', 'latin1'), Buffer.alloc(8)]);
  cr2.writeUInt32LE(16, 4);
  assert.equal(rawKind(cr2), 'cr2', 'CR2');
  assert.equal(rawKind(Buffer.from('\0\0\0\x18ftypcrx \0\0\0\x01', 'latin1')), 'cr3', 'CR3');
  assert.equal(rawKind(Buffer.from('FUJIFILMCCD-RAW 0201', 'latin1')), 'raf', 'RAF');
  assert.equal(isRawBytes(fixtureDng(60, 40)), true);
});

test('rawKind: pictures, and what is too short or broken, are not', async () => {
  const picture = sharp({ create: { width: 40, height: 30, channels: 3, background: '#c63' } });
  for (const format of ['jpeg', 'png', 'tiff', 'webp'] as const) {
    assert.equal(rawKind(await picture.clone().toFormat(format).toBuffer()), null, format);
  }
  // sharp writes a TIFF's pixels before its directory: byte 8 is the first pixel, here "CR".
  const px = Buffer.alloc(4 * 4 * 3, 0x80);
  px.write('CR\x02\0', 0, 'latin1');
  const crPixel = await sharp(px, { raw: { width: 4, height: 4, channels: 3 } }).tiff({ compression: 'none' }).toBuffer();
  assert.equal(crPixel.subarray(8, 10).toString('latin1'), 'CR');
  assert.equal(rawKind(crPixel), null, 'a TIFF whose first pixel reads "CR"');
  assert.equal(rawKind(tiffIfd0([[254, 4, 0], [271, 2, 'SONY']])), null, 'a full-resolution first page');
  assert.equal(rawKind(tiffIfd0([[254, 4, 2]])), null, 'one page of many, full size');
  assert.equal(rawKind(new Uint8Array()), null);
  assert.equal(rawKind(Buffer.from('II*\0', 'latin1')), null, 'a header and nothing else');
  const pastTheEnd = tiffIfd0([[254, 4, 1]]);
  pastTheEnd.writeUInt32LE(4000, 4);
  assert.equal(rawKind(pastTheEnd), null, 'an IFD past the end');
  const counted = tiffIfd0([[256, 4, 10]]);
  counted.writeUInt16LE(900, 8);
  assert.equal(rawKind(counted), null, 'more entries than the file holds');
  const makeOut = tiffIfd0([[254, 4, 1], [271, 2, 'SONY CORPORATION']]);
  makeOut.writeUInt32LE(9000, 8 + 2 + 12 + 8);
  assert.equal(rawKind(makeOut), 'raw', 'a Make past the end is no make');
  assert.equal(rawKind(fixtureDng(60, 40).subarray(0, 64)), null, 'cut before its first directory');
});

test('rawExtension: the name\'s own for a RAW name, else what the bytes say, else null', async () => {
  const jpeg = await sharp({ create: { width: 4, height: 4, channels: 3, background: '#c63' } }).jpeg().toBuffer();
  assert.equal(rawExtension('DSC01234.ARW', jpeg), '.arw');
  assert.equal(rawExtension('/shoot/R0002464.DNG', fixtureDng(60, 40)), '.dng');
  assert.equal(rawExtension('1797971102000_R0002464.jpeg', fixtureDng(60, 40)), '.dng');
  assert.equal(rawExtension('DSC01234.jpg', tiffIfd0([[254, 4, 1], [271, 2, 'SONY']])), '.arw');
  assert.equal(rawExtension('photo.jpeg', jpeg), null);
});
