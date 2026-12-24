import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import sharp from 'sharp';
import { readTiff16, writeTiff16 } from './tiff16';

const { ffmpeg, ffmpegOut, hasFfmpeg } = await import('../motion/ffmpeg.ts');
const FFMPEG = await hasFfmpeg();

const scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'recolour-tiff16-'));
after(() => fs.rm(scratch, { recursive: true, force: true }));

// An odd size, every value different, black and white at the start.
const W = 37, H = 23;
function values(): Uint16Array {
  const rgb = new Uint16Array(W * H * 3);
  let s = 7;
  for (let i = 0; i < rgb.length; i++) rgb[i] = (s = (Math.imul(s, 1103515245) + 12345) >>> 0) >>> 16;
  rgb.set([0, 65535, 1], 0);
  return rgb;
}

describe('recolour: 16-bit TIFF', () => {
  it('reads back exactly what it wrote', async () => {
    const rgb = values();
    const back = await readTiff16(writeTiff16(W, H, rgb));
    assert.deepEqual([back.width, back.height], [W, H]);
    assert.deepEqual(back.rgb, rgb);
  });

  it('is a 16-bit RGB TIFF to sharp', async () => {
    const m = await sharp(writeTiff16(W, H, values())).metadata();
    assert.deepEqual([m.format, m.depth, m.channels, m.width, m.height], ['tiff', 'ushort', 3, W, H]);
  });

  it('reads an 8-bit TIFF with alpha as 16-bit RGB', async () => {
    const px = Buffer.alloc(W * H * 4);
    for (let i = 0; i < px.length; i++) px[i] = (i * 7) & 255;
    const tif = await sharp(px, { raw: { width: W, height: H, channels: 4 } }).tiff({ compression: 'lzw' }).toBuffer();
    const back = await readTiff16(tif);
    for (let p = 0; p < W * H; p++) for (let c = 0; c < 3; c++) assert.equal(back.rgb[p * 3 + c], px[p * 4 + c] * 257);
  });

  it('refuses values that are not the picture’s size', () => {
    assert.throws(() => writeTiff16(W, H, new Uint16Array(W * H * 3 - 1)));
  });
});

describe('recolour: 16-bit TIFF and ffmpeg', { skip: !FFMPEG && 'ffmpeg not found' }, () => {
  it('ffmpeg reads the same values', async () => {
    const rgb = values();
    const file = path.join(scratch, 'chart.tif');
    await fs.writeFile(file, writeTiff16(W, H, rgb));
    const raw = await ffmpegOut(['-i', file, '-f', 'rawvideo', '-pix_fmt', 'rgb48le', '-']);
    assert.equal(raw.length, rgb.length * 2);
    for (let i = 0; i < rgb.length; i++) assert.equal(raw.readUInt16LE(i * 2), rgb[i]);
  });

  it('reads a 16-bit LZW TIFF with alpha, as Resolve may write one', async () => {
    const rgb = values();
    const src = path.join(scratch, 'plain.tif');
    const lzw = path.join(scratch, 'lzw.tif');
    await fs.writeFile(src, writeTiff16(W, H, rgb));
    await ffmpeg(['-i', src, '-c:v', 'tiff', '-compression_algo', 'lzw', '-pix_fmt', 'rgba64le', '-frames:v', '1', '-update', '1', lzw]);
    assert.equal((await sharp(lzw).metadata()).channels, 4);
    assert.deepEqual((await readTiff16(lzw)).rgb, rgb);
  });
});
