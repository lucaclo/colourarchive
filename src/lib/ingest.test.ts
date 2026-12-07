import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';

import { guessMedium, parseExif } from './ingest.ts';

// Issue #109: a picture with nothing to guess from gets no medium, not film.

test('guessMedium: a scanner signature is film, in the camera or the software', () => {
  assert.equal(guessMedium({ camera: 'NORITSU KOKI QSS-32_33' }), 'film');
  assert.equal(guessMedium({ software: 'VueScan 9.7' }), 'film');
});

test('guessMedium: a camera model with exposure metadata is digital', () => {
  assert.equal(guessMedium({ camera: 'SONY ILCE-7CM2', iso: 400, aperture: 'f/2.8' }), 'digital');
});

test('guessMedium: no EXIF at all, or a camera name alone, is no guess', () => {
  assert.equal(guessMedium({}), undefined);
  assert.equal(guessMedium({ camera: 'Some Camera' }), undefined);
});

test('a PNG with no EXIF (a screenshot or a paste) reads as no medium', async () => {
  const png = await sharp({ create: { width: 40, height: 30, channels: 3, background: '#3a6' } }).png().toBuffer();
  const meta = await sharp(png).metadata();
  assert.equal(meta.exif, undefined);
  assert.equal(guessMedium(parseExif(meta.exif)), undefined);
});
