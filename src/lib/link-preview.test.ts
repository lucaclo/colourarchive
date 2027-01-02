/**
 * S11: a photo's link preview is 1200 × 630 with the whole photo in it
 * (letterboxed, never cropped) on the viewer's own ground for that photo.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { fitInside, PLAIN_GROUND, PREVIEW_H, PREVIEW_W, previewGround, previewJpeg, swatchAttr } from './link-preview';
import { parseSwatchAttr, tintFrom, VIEWER_TINT } from './ui/photo-tint';
import type { Photo } from './types';

const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'link-preview-'));
after(() => fs.rm(dir, { recursive: true, force: true }));

const colourful: Photo['palette'] = [
  { L: 0.62, C: 0.16, H: 32, share: 0.4 },
  { L: 0.4, C: 0.05, H: 250, share: 0.35 },
  { L: 0.85, C: 0.02, H: 80, share: 0.25 },
];
const grey: Photo['palette'] = [{ L: 0.5, C: 0.005, H: 0, share: 0.7 }, { L: 0.9, C: 0.01, H: 90, share: 0.3 }];

test('the photo fits inside the card at its own shape, touching two edges, whatever its shape', () => {
  for (const [w, h] of [[6000, 4000], [4000, 6000], [3000, 3000], [8000, 2000], [1200, 630], [640, 2400], [300, 200]]) {
    const box = fitInside(w, h);
    assert.ok(box.width <= PREVIEW_W && box.height <= PREVIEW_H, `${w}×${h} inside: ${JSON.stringify(box)}`);
    assert.ok(box.width === PREVIEW_W || box.height === PREVIEW_H, `${w}×${h} as large as fits`);
    assert.ok(Math.abs(box.width / box.height - w / h) < 0.01 * (w / h) + 1 / box.height, `${w}×${h} keeps its shape`);
    assert.ok(box.left >= 0 && box.top >= 0 && box.left + box.width <= PREVIEW_W && box.top + box.height <= PREVIEW_H, 'centred inside');
  }
});

test('the ground is the viewer’s for that photo; a photo with no colour gets the plain dark', () => {
  const tint = tintFrom(parseSwatchAttr(swatchAttr({ palette: colourful })), VIEWER_TINT);
  assert.ok(tint);
  assert.equal(previewGround({ palette: colourful }), tint.base);
  assert.notEqual(tint.base, PLAIN_GROUND);
  assert.equal(previewGround({ palette: grey }), PLAIN_GROUND);
  assert.equal(previewGround({ palette: undefined }), PLAIN_GROUND);
});

/** A test photo: white, with a 24 px red border all round, so a crop shows as a missing edge. */
async function bordered(file: string, width: number, height: number) {
  const inner = await sharp({ create: { width: width - 48, height: height - 48, channels: 3, background: '#ffffff' } }).png().toBuffer();
  await sharp({ create: { width, height, channels: 3, background: '#ff0000' } })
    .composite([{ input: inner, left: 24, top: 24 }])
    .avif({ quality: 80 })
    .toFile(file);
}

const isRed = ([r, g, b]: number[]) => r > 180 && g < 90 && b < 90;
const near = (a: number[], hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return Math.abs(a[0] - (n >> 16)) + Math.abs(a[1] - ((n >> 8) & 255)) + Math.abs(a[2] - (n & 255)) < 24;
};

for (const [label, w, h] of [['landscape', 1500, 1000], ['portrait', 1000, 1500], ['panorama', 3000, 900]] as const) {
  test(`a ${label} photo is letterboxed whole: every edge of it shows, on its ground`, async () => {
    const file = path.join(dir, `${label}.avif`);
    await bordered(file, w, h);
    const photo = { id: label, width: w, height: h, palette: colourful, derivatives: [{ width: w, avif: `/img/${label}.avif` }] };
    const jpeg = await previewJpeg(photo, file);
    const { data, info } = await sharp(jpeg).raw().toBuffer({ resolveWithObject: true });
    assert.equal(info.width, PREVIEW_W);
    assert.equal(info.height, PREVIEW_H);
    const at = (x: number, y: number) => [...data.subarray((y * info.width + x) * 3, (y * info.width + x) * 3 + 3)];
    const box = fitInside(w, h);
    const midX = box.left + Math.floor(box.width / 2), midY = box.top + Math.floor(box.height / 2);
    // The photo's own four edges, each a few px in from the box's.
    assert.ok(isRed(at(box.left + 3, midY)), `left edge ${at(box.left + 3, midY)}`);
    assert.ok(isRed(at(box.left + box.width - 4, midY)), `right edge ${at(box.left + box.width - 4, midY)}`);
    assert.ok(isRed(at(midX, box.top + 3)), `top edge ${at(midX, box.top + 3)}`);
    assert.ok(isRed(at(midX, box.top + box.height - 4)), `bottom edge ${at(midX, box.top + box.height - 4)}`);
    assert.ok(!isRed(at(midX, midY)), 'its middle is the photo’s, not its border');
    // The bars either side (or above and below) are the ground.
    const ground = previewGround(photo);
    if (box.left > 8) assert.ok(near(at(4, midY), ground) && near(at(PREVIEW_W - 5, midY), ground), `side bars ${at(4, midY)} ≈ ${ground}`);
    if (box.top > 8) assert.ok(near(at(midX, 4), ground) && near(at(midX, PREVIEW_H - 5), ground), `top and bottom bars ${at(midX, 4)} ≈ ${ground}`);
  });
}

test('with no file to draw from, the card is the ground alone, at its size', async () => {
  const jpeg = await previewJpeg({ id: 'gone', width: 1500, height: 1000, palette: colourful, derivatives: [] }, path.join(dir, 'missing.avif'));
  const meta = await sharp(jpeg).metadata();
  assert.equal(meta.width, PREVIEW_W);
  assert.equal(meta.height, PREVIEW_H);
});
