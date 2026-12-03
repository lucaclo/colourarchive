import { test } from 'node:test';
import assert from 'node:assert/strict';
import exifReader from 'exif-reader';
import sharp from 'sharp';
import { numbered, savedJpeg, savedName } from './save-photo.ts';

const PLACE = { GPSLatitudeRef: 'N', GPSLatitude: '48/1 51/1 30/1', GPSLongitudeRef: 'E', GPSLongitude: '2/1 17/1 40/1' };
const photo = () => sharp({ create: { width: 301, height: 200, channels: 3, background: '#c63' } })
  .composite([{ input: Buffer.from('<svg width="301" height="200"><circle cx="90" cy="90" r="60" fill="#06c"/></svg>') }])
  .withIccProfile('p3')
  .withExif({ IFD0: { Make: 'SONY', Model: 'ILCE-7CM2' }, IFD2: { DateTimeOriginal: '2026:08:16 10:20:30', MakerNote: 'private', LensModel: 'FE 35mm F2.8 ZA' }, IFD3: PLACE });
const exifOf = async (b: Uint8Array) => exifReader((await sharp(b).metadata()).exif!);
const pixels = (b: Uint8Array) => sharp(b).raw().toBuffer();

async function check(out: Uint8Array, camera = true) {
  const m = await sharp(out).metadata();
  assert.deepEqual([m.format, m.width, m.height], ['jpeg', 301, 200]);
  assert.ok(m.icc, 'its colour profile');
  const exif = await exifOf(out);
  assert.equal(exif.GPSInfo, undefined);
  if (!camera) return exif;
  assert.equal(exif.Image?.Model, 'ILCE-7CM2');
  assert.equal(exif.Photo?.LensModel, 'FE 35mm F2.8 ZA');
  assert.equal(new Date(exif.Photo!.DateTimeOriginal as Date).toISOString(), '2026-08-16T10:20:30.000Z');
  return exif;
}

for (const progressive of [false, true]) {
  test(`a ${progressive ? 'progressive ' : ''}JPEG comes out the same picture, without its place`, async () => {
    const original = await photo().jpeg({ progressive }).toBuffer();
    assert.ok((await exifOf(original)).GPSInfo?.GPSLatitude, 'the original has one');
    const out = await savedJpeg(original);
    const exif = await check(out);
    assert.equal(exif.Photo?.MakerNote, undefined);
    assert.deepEqual(await pixels(out), await pixels(original), 'not made again');
    // Blanked, not only unlinked.
    for (const b of [rationals(48, 51, 30), rationals(2, 17, 40)]) {
      assert.ok(Buffer.from(original).includes(b));
      assert.ok(!Buffer.from(out).includes(b));
    }
  });
}
const rationals = (...n: number[]) => Buffer.from(new Uint32Array(n.flatMap((x) => [x, 1])).buffer);

test('XMP, IPTC, comments and a second picture after the first one go', async () => {
  const jpeg = await photo().jpeg().toBuffer();
  const segment = (marker: number, text: string) => {
    const body = Buffer.from(text);
    return Buffer.concat([Buffer.from([0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 255]), body]);
  };
  const dressed = Buffer.concat([
    jpeg.subarray(0, 2),
    segment(0xe1, 'http://ns.adobe.com/xap/1.0/\0<x exif:GPSLatitude="48,51N"/>'),
    segment(0xe2, 'MPF\0MM'),
    segment(0xed, 'Photoshop 3.0\0Eiffel Tower'),
    segment(0xfe, 'Eiffel Tower'),
    jpeg.subarray(2),
    jpeg,
  ]);
  const out = await savedJpeg(dressed);
  await check(out);
  assert.ok(!/GPSLatitude|Eiffel Tower|MPF/.test(Buffer.from(out).toString('latin1')));
  assert.deepEqual(Buffer.from(out), Buffer.from(await savedJpeg(jpeg)));
});

test('a TIFF, a PNG and an AVIF come out as a JPEG', async () => {
  for (const kind of ['tiff', 'png', 'avif'] as const) {
    const original = await photo().toFormat(kind).toBuffer();
    await check(await savedJpeg(original), kind !== 'tiff'); // sharp writes a TIFF no camera tags
  }
});

test('a JPEG whose metadata can’t be read is made again without any', async () => {
  const jpeg = await photo().jpeg().toBuffer();
  const at = jpeg.indexOf('Exif\0\0');
  jpeg.writeUInt32LE(0xfffffff0, at + 10); // its first tags, past the end
  const out = await savedJpeg(jpeg);
  const m = await sharp(out).metadata();
  assert.deepEqual([m.width, m.height, Boolean(m.icc), m.exif], [301, 200, true, undefined]);
});

test('names: as given, as .jpg, and numbered in the order shown', () => {
  assert.equal(savedName({ id: '565484189ea49d0a', filename: 'DSC01234.565484189ea49d0a.TIF' }), 'DSC01234.jpg');
  assert.equal(savedName({ id: 'x', filename: 'IMG.2.x.jpeg' }), 'IMG.2.jpg');
  assert.deepEqual(numbered(['a.jpg', 'b.jpg']), ['01 a.jpg', '02 b.jpg']);
  assert.equal(numbered(Array(120).fill('a.jpg'))[2], '003 a.jpg');
});
