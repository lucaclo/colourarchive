import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import exifReader from 'exif-reader';
import sharp from 'sharp';
import { linearToOklab, makeGrade, srgbDecode, type PaletteSwatch } from './grade';
import { exifFor, previewJpeg, recolourJpeg } from './render';
import { bakeTable, lookup } from './table';

const { hasFfmpeg } = await import('../motion/ffmpeg.ts');
const FFMPEG = await hasFfmpeg();

const TEAL_ORANGE: PaletteSwatch[] = [
  { L: 0.55, C: 0.09, H: 200, share: 0.35 },
  { L: 0.7, C: 0.13, H: 55, share: 0.25 },
  { L: 0.3, C: 0.01, H: 0, share: 0.25 },
  { L: 0.5, C: 0.18, H: 25, share: 0.05 },
  { L: 0.9, C: 0.03, H: 85, share: 0.1 },
];

const lab = (r: number, g: number, b: number) => linearToOklab(srgbDecode(r), srgbDecode(g), srgbDecode(b), new Float64Array(3));
const dE = (x: ArrayLike<number>, y: ArrayLike<number>) => {
  const a = lab(x[0], x[1], x[2]), b = lab(y[0], y[1], y[2]);
  return 100 * Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
};

// Stored landscape, 240 × 160, with Orientation 6: upright it is portrait,
// 160 × 240. The gradient has no symmetry a wrong turn could hide behind.
const W = 240, H = 160;
async function original(): Promise<Buffer> {
  const px = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 3;
    px[i] = Math.round((x / (W - 1)) * 255);
    px[i + 1] = Math.round((y / (H - 1)) * 220 + 20);
    px[i + 2] = Math.round(((x + y) / (W + H - 2)) * 180 + 40);
  }
  return sharp(px, { raw: { width: W, height: H, channels: 3 } })
    .withExif({ IFD0: { Make: 'SONY', Model: 'ILCE-7CM2' } })
    .withMetadata({ orientation: 6 })
    .jpeg({ quality: 100, chromaSubsampling: '4:4:4' })
    .toBuffer();
}
/** The original as it stands: upright sRGB pixels. */
const upright = (jpeg: Buffer) => sharp(jpeg).autoOrient().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
/** The same 200 places every run. */
function places(n: number, count: number, seed = 5): number[] {
  let s = seed;
  const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  return Array.from({ length: count }, () => Math.floor(rnd() * n));
}

describe('recolour: the full-size Image', { skip: !FFMPEG && 'ffmpeg not found' }, () => {
  it('is the table through ffmpeg, upright, the Exif kept with Orientation 1', async () => {
    const input = await original();
    assert.equal((await sharp(input).metadata()).orientation, 6, 'the original is turned');
    const table = bakeTable(makeGrade(TEAL_ORANGE), 0.8);
    const out = await recolourJpeg(input, table);

    const m = await sharp(out).metadata();
    assert.deepEqual([m.format, m.width, m.height], ['jpeg', H, W], 'upright: portrait');
    assert.equal(m.orientation, 1);
    assert.ok(m.icc, 'an sRGB profile');
    assert.equal(m.chromaSubsampling, '4:4:4');
    const exif = exifReader(m.exif!);
    assert.equal(exif.Image?.Make, 'SONY');
    assert.equal(exif.Image?.Model, 'ILCE-7CM2');
    assert.equal(exif.Image?.Orientation, 1);
    assert.equal(exif.Image?.Software, 'Colour Archive');

    const before = await upright(input);
    const after = await sharp(out).raw().toBuffer();
    const want = new Float64Array(3);
    const errs = places(before.info.width * before.info.height, 200).map((p) => {
      const i = p * 3;
      lookup(table, before.data[i] / 255, before.data[i + 1] / 255, before.data[i + 2] / 255, want);
      return dE(want, [after[i] / 255, after[i + 1] / 255, after[i + 2] / 255]);
    });
    assert.ok(Math.max(...errs) < 1.5, `worst ΔE ${Math.max(...errs).toFixed(2)}`);
  });

  it('changes nothing at strength 0', async () => {
    const input = await original();
    const out = await recolourJpeg(input, bakeTable(makeGrade(TEAL_ORANGE), 0));
    const before = await upright(input);
    const after = await sharp(out).raw().toBuffer({ resolveWithObject: true });
    assert.deepEqual([after.info.width, after.info.height], [before.info.width, before.info.height]);
    const errs = places(before.info.width * before.info.height, 200).map((p) => {
      const i = p * 3;
      return dE([before.data[i] / 255, before.data[i + 1] / 255, before.data[i + 2] / 255], [after.data[i] / 255, after.data[i + 1] / 255, after.data[i + 2] / 255]);
    });
    assert.ok(Math.max(...errs) < 1, `worst ΔE ${Math.max(...errs).toFixed(2)}`);
    // Every pixel as the same picture saved at q95 straight away: nothing of its own
    // on the way (JPEG's own error reaches ΔE 1.1 at a pixel or two of this gradient).
    const plain = await sharp(await sharp(before.data, { raw: before.info }).jpeg({ quality: 95, chromaSubsampling: '4:4:4' }).toBuffer()).raw().toBuffer();
    let worst = 0;
    for (let i = 0; i < plain.length; i++) worst = Math.max(worst, Math.abs(plain[i] - after.data[i]));
    assert.ok(worst <= 1, `${worst} levels from a plain q95`);
  });

  it('says Software "Colour Archive" when the original had no Exif', async () => {
    const plain = await sharp({ create: { width: 40, height: 30, channels: 3, background: '#3a7' } }).png().toBuffer();
    const out = await recolourJpeg(plain, bakeTable(makeGrade(TEAL_ORANGE), 1));
    const m = await sharp(out).metadata();
    assert.deepEqual([m.width, m.height], [40, 30]);
    assert.equal(exifReader(m.exif!).Image?.Software, 'Colour Archive');
  });

  it('takes a 16-bit original', async () => {
    const px = new Uint16Array(64 * 8 * 3);
    for (let i = 0; i < 64 * 8; i++) { px[i * 3] = (i % 64) * 1040; px[i * 3 + 1] = 30000; px[i * 3 + 2] = 65535 - (i % 64) * 1040; }
    const png = await sharp(px, { raw: { width: 64, height: 8, channels: 3 } }).toColourspace('rgb16').png().toBuffer();
    assert.equal((await sharp(png).metadata()).depth, 'ushort');
    const out = await recolourJpeg(png, bakeTable(makeGrade(TEAL_ORANGE), 0));
    const after = await sharp(out).raw().toBuffer();
    let worst = 0;
    for (let i = 0; i < px.length; i += 3) {
      worst = Math.max(worst, dE([px[i] / 65535, px[i + 1] / 65535, px[i + 2] / 65535], [after[i] / 255, after[i + 1] / 255, after[i + 2] / 255]));
    }
    assert.ok(worst < 1, `worst ΔE ${worst.toFixed(2)}`);
  });
});

describe('recolour: the preview', () => {
  it('is a JPEG, upright, at most 2048 px, without metadata', async () => {
    const big = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: '#c63' } })
      .withIccProfile('p3')
      .withExif({ IFD0: { Make: 'SONY' } })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();
    const m = await sharp(await previewJpeg(big)).metadata();
    assert.deepEqual([m.format, m.width, m.height], ['jpeg', 1365, 2048]);
    assert.equal(m.exif, undefined);
    assert.equal(m.icc, undefined);
    assert.equal(m.orientation, undefined);
  });
});

// A big-endian block, as Apple's and Nikon's are, built by hand: IFD0 with Make,
// Orientation 6 and the Exif pointer; the Exif IFD with the pixel size; IFD1
// with a thumbnail.
function bigEndianExif({ orientation = true } = {}): Buffer {
  const t = Buffer.alloc(200);
  t.write('MM', 0, 'latin1');
  t.writeUInt16BE(42, 2);
  t.writeUInt32BE(8, 4);
  const entry = (at: number, tag: number, type: number, count: number, value: number, short = false) => {
    t.writeUInt16BE(tag, at);
    t.writeUInt16BE(type, at + 2);
    t.writeUInt32BE(count, at + 4);
    if (short) t.writeUInt16BE(value, at + 8);
    else t.writeUInt32BE(value, at + 8);
  };
  // IFD0 at 8: 3 entries (10–46), then the next IFD's offset: IFD1 at 84.
  t.writeUInt16BE(3, 8);
  entry(10, 0x010f, 2, 6, 120); // Make → "Apple\0" at 120
  if (orientation) entry(22, 0x0112, 3, 1, 6, true); // Orientation 6
  else entry(22, 0x0128, 3, 1, 2, true); // or ResolutionUnit in its place
  entry(34, 0x8769, 4, 1, 50); // Exif IFD at 50
  t.writeUInt32BE(84, 46);
  // Exif IFD at 50: PixelX, PixelY (LONG), no next.
  t.writeUInt16BE(2, 50);
  entry(52, 0xa002, 4, 1, 4032);
  entry(64, 0xa003, 4, 1, 3024);
  t.writeUInt32BE(0, 76);
  // IFD1 at 84: thumbnail offset and length.
  t.writeUInt16BE(2, 84);
  entry(86, 0x0201, 4, 1, 140);
  entry(98, 0x0202, 4, 1, 9);
  t.writeUInt32BE(0, 110);
  t.write('Apple\0', 120, 'latin1');
  t.write('THUMBNAIL', 140, 'latin1');
  return Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), t]);
}

describe('recolour: the Exif it keeps', () => {
  it('is upright, the new size, says Software and has no thumbnail (big-endian)', () => {
    const before = bigEndianExif();
    assert.equal(exifReader(before).Image?.Orientation, 6);
    const after = exifFor(before, 3024, 4032)!;
    const exif = exifReader(after);
    assert.equal(exif.Image?.Make, 'Apple');
    assert.equal(exif.Image?.Orientation, 1);
    assert.equal(exif.Image?.Software, 'Colour Archive');
    assert.equal(exif.Photo?.PixelXDimension, 3024);
    assert.equal(exif.Photo?.PixelYDimension, 4032);
    assert.equal(exif.Thumbnail, undefined);
    assert.ok(!after.includes(Buffer.from('THUMBNAIL')), 'its bytes blanked');
  });

  it('says Orientation 1 where the original said none', () => {
    const before = bigEndianExif({ orientation: false });
    assert.equal(exifReader(before).Image?.Orientation, undefined);
    const after = exifReader(exifFor(before, 8, 8)!);
    assert.deepEqual([after.Image?.Orientation, after.Image?.ResolutionUnit, after.Image?.Make], [1, 2, 'Apple']);
  });

  it('replaces a Software already there, and refuses what isn’t Exif', () => {
    const one = exifFor(bigEndianExif(), 10, 10, 'First')!;
    const two = exifFor(one, 10, 10)!;
    assert.equal(exifReader(two).Image?.Software, 'Colour Archive');
    assert.equal(exifReader(two).Image?.Orientation, 1);
    assert.equal(exifFor(Buffer.from('not exif at all'), 1, 1), null);
  });
});
