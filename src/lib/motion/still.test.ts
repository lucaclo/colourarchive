import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { parseExif, guessMedium } from '../ingest.ts';
import { exifFor, exifDate, dms, stillJpeg } from './still.ts';

const IPHONE = {
  make: 'Apple', model: 'iPhone 15 Pro',
  capturedAt: '2026-11-29T01:30:00.000Z', offset: '+08:00',
  location: { lat: 22.2786, lon: 114.16 },
};
const SONY = { make: null, model: null, capturedAt: '2026-11-30T15:00:00.000Z', offset: null, location: null };

test('EXIF fields from what the clip knows', () => {
  assert.deepEqual(exifFor(IPHONE), {
    IFD0: { Software: 'Colour Archive moving photo', Make: 'Apple', Model: 'iPhone 15 Pro' },
    IFD2: { DateTimeOriginal: '2026:11:29 09:30:00', OffsetTimeOriginal: '+08:00' },
    IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '22/1 16/1 42960/1000', GPSLongitudeRef: 'E', GPSLongitude: '114/1 9/1 36000/1000' },
  });
  assert.deepEqual(exifFor(SONY), {
    IFD0: { Software: 'Colour Archive moving photo' },
    IFD2: { DateTimeOriginal: '2026:11:30 15:00:00', OffsetTimeOriginal: '+00:00' },
  });
  assert.deepEqual(exifFor({ make: null, model: null, capturedAt: null, offset: null, location: null }), {
    IFD0: { Software: 'Colour Archive moving photo' },
  });
});

test('the camera’s clock, and degrees as three rationals', () => {
  assert.equal(exifDate('2026-11-29T20:30:00.000Z', '-05:00'), '2026:11:29 15:30:00');
  assert.equal(exifDate('2026-12-31T20:30:00.000Z', '+05:30'), '2027:01:01 02:00:00');
  assert.equal(dms(-33.8568), '33/1 51/1 24480/1000');
  assert.equal(dms(0), '0/1 0/1 0/1000');
});

test('round trip: the archive reads the still’s date, camera and place back', async () => {
  const png = await sharp({ create: { width: 64, height: 48, channels: 3, background: '#4080c0' } }).png().toBuffer();
  const jpeg = await stillJpeg(png, IPHONE);
  const meta = await sharp(jpeg).metadata();
  assert.equal(meta.format, 'jpeg');
  assert.equal(meta.chromaSubsampling, '4:4:4');
  const exif = parseExif(meta.exif);
  assert.equal(exif.capturedAt, '2026-11-29T09:30:00.000Z', 'wall clock, as the archive stores it');
  assert.equal(exif.offset, '+08:00');
  assert.equal(exif.camera, 'Apple iPhone 15 Pro');
  assert.deepEqual(exif.location, { lat: 22.2786, lon: 114.16 });

  const south = parseExif((await sharp(await stillJpeg(png, { ...IPHONE, location: { lat: -33.8568, lon: -70.6483 } })).metadata()).exif);
  assert.deepEqual(south.location, { lat: -33.8568, lon: -70.6483 });

  const utc = parseExif((await sharp(await stillJpeg(png, SONY)).metadata()).exif);
  assert.equal(utc.capturedAt, '2026-11-30T15:00:00.000Z');
  assert.equal(utc.offset, '+00:00');
  assert.equal(utc.camera, undefined);
  assert.equal(utc.location, undefined);
});

test('a moving photo’s still reads as digital from its own EXIF, camera or not', async () => {
  const png = await sharp({ create: { width: 32, height: 24, channels: 3, background: '#808080' } }).png().toBuffer();
  for (const p of [IPHONE, SONY, { make: null, model: null, capturedAt: null, offset: null, location: null }]) {
    const exif = parseExif((await sharp(await stillJpeg(png, p)).metadata()).exif);
    assert.equal(exif.software, 'Colour Archive moving photo');
    assert.equal(guessMedium(exif), 'digital');
  }
  // Nothing else changed: no camera signature is still no guess (#109).
  assert.equal(guessMedium({ software: 'Some editor' }), undefined);
});
