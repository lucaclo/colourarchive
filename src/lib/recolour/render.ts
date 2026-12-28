import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { whileBusy } from '../busy';
import { ffmpeg } from '../motion/ffmpeg';
import { toCube, type Table } from './table';

// Recolour's pictures (#227), made on the Mac: the preview-size JPEG the sheet
// shows, and the full-size Image through ffmpeg's lut3d, the same table the
// preview shader reads (table.ts).
//
// The full-size path is 16-bit from end to end: sharp decodes the original to
// upright sRGB, ffmpeg applies the table (tetrahedral) on rgb48le, and the
// result is rounded to 8 bits once, for the JPEG. Two sharp traps on the way
// (sharp 0.34): an 8-bit source turned into rgb16 by sharp comes out as v×256,
// not v×257 (white is 0.996), so 8-bit sources are widened here; and a 16-bit
// raw input given an ICC profile comes out wrong (dark values crushed), so the
// 16-bit result is brought to 8 bits here before sharp sees it.
//
// With masks (#231 W8) the same pass grades the photo three ways and blends
// them by the mattes, still 16 bits throughout: three lut3d, the masks' sky
// and people planes widened to 16 bits and scaled to the photo (bilinear, as
// the preview shader samples them), and two maskedmerge, as `blendRegions`
// (region-grade.ts) has it.

export const PREVIEW_EDGE = 2048;
export const SOFTWARE = 'Colour Archive';
/** The Image's scratch folder in the temp folder: this, then six letters or digits (mkdtemp). Swept in imports.ts when a crash leaves one. */
export const RENDER_DIR_PREFIX = 'colour-archive-recolour-render-';

/** The sheet's picture: JPEG, long edge at most 2048 px, sRGB, upright, no metadata. */
export function previewJpeg(input: Buffer | string): Promise<Buffer> {
  return sharp(input, { failOn: 'none' })
    .autoOrient()
    .resize({ width: PREVIEW_EDGE, height: PREVIEW_EDGE, fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#ffffff' })
    .toColourspace('srgb')
    .jpeg({ quality: 90, chromaSubsampling: '4:4:4' })
    .toBuffer();
}

/** Characters ffmpeg's filter string would read as its own. A temp path has none. */
const FILTER_SPECIAL = /[:'\\,;[\]=]/;

/** The Image with masks: `table` is then the rest's, these the others', blended by `masks`. */
export interface Regions {
  people: Table;
  /** Null: no sky grade (the sky matte counts for nothing). */
  sky: Table | null;
  /** The photo's masks (masks.ts): an RGB PNG, R sky, G people, upright at any size (scaled to the photo's). */
  masks: Buffer;
}

/**
 * The photo through `table`, full size, as a JPEG: quality 95, 4:4:4, sRGB
 * profile, upright, with the original's Exif (Orientation 1, Software "Colour
 * Archive"). `exif` stands in for the file's own when sharp can't read it there
 * (an imported HEIC, kept as a TIFF, or an imported TIFF). With `regions`, the
 * three tables blended by the masks (`regionsPass`).
 */
export function recolourJpeg(input: Buffer | string, table: Table, opts: { exif?: Buffer | null; regions?: Regions } = {}): Promise<Buffer> {
  return whileBusy(async () => {
    const meta = await sharp(input, { failOn: 'none' }).metadata();
    const exif = opts.exif !== undefined ? opts.exif : (meta.exif ?? null);
    const { pixels, width, height } = await decode16(input, meta.depth === 'ushort');

    const dir = await fs.mkdtemp(path.join(os.tmpdir(), RENDER_DIR_PREFIX));
    try {
      const src = path.join(dir, 'in.rgb');
      const cube = path.join(dir, 'grade.cube');
      const out = path.join(dir, 'out.rgb');
      if (FILTER_SPECIAL.test(cube)) throw new Error(`ffmpeg’s filter can’t name this temp path: ${cube}`);
      await fs.writeFile(src, pixels);
      if (opts.regions) {
        await regionsPass(dir, src, out, width, height, table, opts.regions);
      } else {
        await fs.writeFile(cube, toCube(table));
        await ffmpeg([
          '-f', 'rawvideo', '-pix_fmt', 'rgb48le', '-s', `${width}x${height}`, '-i', src,
          '-vf', `lut3d=file=${cube}:interp=tetrahedral`,
          '-f', 'rawvideo', '-pix_fmt', 'rgb48le', out,
        ]);
      }
      const graded = await fs.readFile(out);
      if (graded.length !== width * height * 6) throw new Error(`ffmpeg gave ${graded.length} bytes for ${width}×${height}`);

      const image = sharp(to8(graded), { raw: { width, height, channels: 3 } }).withIccProfile('srgb');
      const edited = exif && exifFor(exif, width, height);
      if (!edited) {
        return image.withExif({ IFD0: { Software: SOFTWARE } }).jpeg({ quality: 95, chromaSubsampling: '4:4:4' }).toBuffer();
      }
      return withExifSegment(await image.jpeg({ quality: 95, chromaSubsampling: '4:4:4' }).toBuffer(), edited);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
}

/**
 * The region grade in one ffmpeg pass, `src` (rgb48le, width × height) to
 * `out` (the same): the photo split through the rest's, the people's and the
 * sky's lut3d (tetrahedral) as gbrp16le; each matte one plane of the masks
 * (extractplanes), made 16 bits (v × 257), scaled to the photo (bilinear,
 * centre-aligned as the shader's LINEAR) and copied into all three planes
 * (mergeplanes), with no colour conversion; then people over the rest and the
 * sky over that (maskedmerge: base + mask × (overlay − base)).
 */
async function regionsPass(dir: string, src: string, out: string, width: number, height: number, rest: Table, regions: Regions): Promise<void> {
  const cube = (name: string) => path.join(dir, `${name}.cube`);
  const masks = path.join(dir, 'masks.png');
  for (const c of [cube('rest'), cube('people'), cube('sky')]) if (FILTER_SPECIAL.test(c)) throw new Error(`ffmpeg’s filter can’t name this temp path: ${c}`);
  await fs.writeFile(cube('rest'), toCube(rest));
  await fs.writeFile(cube('people'), toCube(regions.people));
  if (regions.sky) await fs.writeFile(cube('sky'), toCube(regions.sky));
  await fs.writeFile(masks, regions.masks);
  const lut = (from: string, name: string) => `[${from}]lut3d=file=${cube(name)}:interp=tetrahedral[${name}]`;
  const matte = (from: string, to: string) =>
    `[${from}]format=gray16le,scale=${width}:${height}:flags=bilinear,split=3[${to}0][${to}1][${to}2];`
    + `[${to}0][${to}1][${to}2]mergeplanes=map0s=0:map0p=0:map1s=1:map1p=0:map2s=2:map2p=0:format=gbrp16le[${to}]`;
  const graph = regions.sky
    ? [
      '[0:v]format=gbrp16le,split=3[a][b][c]', lut('a', 'rest'), lut('b', 'people'), lut('c', 'sky'),
      '[1:v]extractplanes=r+g[r][g]', matte('r', 'skym'), matte('g', 'peoplem'),
      '[rest][people][peoplem]maskedmerge[under]', '[under][sky][skym]maskedmerge,format=rgb48le[out]',
    ]
    : [
      '[0:v]format=gbrp16le,split=2[a][b]', lut('a', 'rest'), lut('b', 'people'),
      '[1:v]extractplanes=g[g]', matte('g', 'peoplem'),
      '[rest][people][peoplem]maskedmerge,format=rgb48le[out]',
    ];
  await ffmpeg([
    '-f', 'rawvideo', '-pix_fmt', 'rgb48le', '-s', `${width}x${height}`, '-i', src,
    '-i', masks,
    '-filter_complex', graph.join(';'), '-map', '[out]', '-frames:v', '1',
    '-f', 'rawvideo', '-pix_fmt', 'rgb48le', out,
  ]);
}

/**
 * The region grade on 16-bit pixels (rgb48le, upright), as the Image makes it,
 * before the JPEG: for the tests, which read it back at 16 bits.
 */
export function regionsRgb48(pixels: Buffer, width: number, height: number, rest: Table, regions: Regions): Promise<Buffer> {
  return whileBusy(async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), RENDER_DIR_PREFIX));
    try {
      const src = path.join(dir, 'in.rgb');
      const out = path.join(dir, 'out.rgb');
      await fs.writeFile(src, pixels);
      await regionsPass(dir, src, out, width, height, rest, regions);
      const graded = await fs.readFile(out);
      if (graded.length !== width * height * 6) throw new Error(`ffmpeg gave ${graded.length} bytes for ${width}×${height}`);
      return graded;
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
}

/** Upright sRGB, 16 bits a channel, little-endian (rgb48le; every Mac is little-endian). */
async function decode16(input: Buffer | string, deep: boolean): Promise<{ pixels: Buffer; width: number; height: number }> {
  const base = sharp(input, { failOn: 'none' }).autoOrient().flatten({ background: '#ffffff' });
  if (deep) {
    const { data, info } = await base.toColourspace('rgb16').raw({ depth: 'ushort' }).toBuffer({ resolveWithObject: true });
    if (info.channels !== 3) throw new Error(`${info.channels} channels after flatten`);
    return { pixels: data, width: info.width, height: info.height };
  }
  const { data, info } = await base.toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
  if (info.channels !== 3) throw new Error(`${info.channels} channels after flatten`);
  const wide = new Uint16Array(data.length);
  for (let i = 0; i < data.length; i++) wide[i] = data[i] * 257;
  return { pixels: Buffer.from(wide.buffer), width: info.width, height: info.height };
}

/** rgb48le to 8 bits, rounded. */
function to8(graded: Buffer): Uint8ClampedArray {
  const aligned = graded.byteOffset % 2 ? Buffer.from(graded) : graded;
  const u = new Uint16Array(aligned.buffer, aligned.byteOffset, aligned.length / 2);
  const out = new Uint8ClampedArray(u.length);
  for (let i = 0; i < u.length; i++) out[i] = u[i] / 257;
  return out;
}

// --- Exif ---------------------------------------------------------------------

const EXIF_HEADER = Buffer.from('Exif\0\0', 'latin1');
const ORIENTATION = 0x0112;
const SOFTWARE_TAG = 0x0131;
const EXIF_IFD = 0x8769;
const PIXEL_X = 0xa002;
const PIXEL_Y = 0xa003;
const THUMB_AT = 0x0201;
const THUMB_LENGTH = 0x0202;
const SHORT = 3;
const LONG = 4;
const ASCII = 2;

/**
 * The original's Exif block, made right for the recoloured picture: upright
 * (Orientation 1), its pixel size, Software "Colour Archive", and no thumbnail
 * (it would show the old colours). Nothing in the block moves: IFD0 is written
 * again at its end with Software in it and the header pointed there, so every
 * offset into the block (a maker note's among them) still holds. Null when the
 * block can't be read or won't fit in a JPEG segment.
 */
export function exifFor(exif: Uint8Array, width: number, height: number, software = SOFTWARE): Buffer | null {
  const whole = Buffer.from(exif);
  const t = Buffer.from(whole.subarray(0, 6).equals(EXIF_HEADER) ? whole.subarray(6) : whole);
  if (t.length < 8) return null;
  const order = t.toString('latin1', 0, 2);
  if (order !== 'II' && order !== 'MM') return null;
  const le = order === 'II';
  const u16 = (o: number) => (le ? t.readUInt16LE(o) : t.readUInt16BE(o));
  const u32 = (o: number) => (le ? t.readUInt32LE(o) : t.readUInt32BE(o));
  const w16 = (b: Buffer, o: number, v: number) => (le ? b.writeUInt16LE(v, o) : b.writeUInt16BE(v, o));
  const w32 = (b: Buffer, o: number, v: number) => (le ? b.writeUInt32LE(v, o) : b.writeUInt32BE(v, o));
  if (u16(2) !== 42) return null;

  /** An IFD's entry offsets and the offset of its next-IFD pointer, or null when it runs off the block. */
  const ifd = (at: number) => {
    if (!at || at + 2 > t.length) return null;
    const n = u16(at);
    const end = at + 2 + 12 * n;
    if (end + 4 > t.length) return null;
    return { entries: Array.from({ length: n }, (_, i) => at + 2 + 12 * i), next: end };
  };
  /** Write one SHORT or LONG value into an entry, in place. */
  const setNumber = (e: number, v: number) => {
    const type = v <= 0xffff ? SHORT : LONG;
    w16(t, e + 2, type);
    w32(t, e + 4, 1);
    t.fill(0, e + 8, e + 12);
    if (type === SHORT) w16(t, e + 8, v);
    else w32(t, e + 8, v);
  };

  const ifd0At = u32(4);
  const ifd0 = ifd(ifd0At);
  if (!ifd0) return null;

  // The pixel size, in the Exif sub-IFD.
  const exifEntry = ifd0.entries.find((e) => u16(e) === EXIF_IFD);
  const sub = exifEntry !== undefined ? ifd(u32(exifEntry + 8)) : null;
  for (const e of sub?.entries ?? []) {
    if (u16(e) === PIXEL_X) setNumber(e, width);
    if (u16(e) === PIXEL_Y) setNumber(e, height);
  }

  // No thumbnail: its bytes blanked, its IFD left out.
  const ifd1 = ifd(u32(ifd0.next));
  if (ifd1) {
    const find = (tag: number) => ifd1.entries.find((e) => u16(e) === tag);
    const at = find(THUMB_AT), length = find(THUMB_LENGTH);
    if (at !== undefined && length !== undefined) {
      const from = u32(at + 8), to = from + u32(length + 8);
      if (to <= t.length) t.fill(0, from, to);
    }
    t.fill(0, u32(ifd0.next), ifd1.next + 4);
  }

  // IFD0 again, at the end: Orientation 1, Software ours, tags in order.
  // (Orientation is written even where the original had none, as sharp's keepExif does.)
  const entries = ifd0.entries
    .filter((e) => u16(e) !== SOFTWARE_TAG && u16(e) !== ORIENTATION)
    .map((e) => Buffer.from(t.subarray(e, e + 12)));
  const upright = Buffer.alloc(12);
  w16(upright, 0, ORIENTATION);
  w16(upright, 2, SHORT);
  w32(upright, 4, 1);
  w16(upright, 8, 1);
  entries.push(upright);
  const text = Buffer.from(`${software}\0`, 'latin1');
  const pad = (n: number) => Buffer.alloc(n % 2);
  const textAt = t.length + pad(t.length).length;
  const tail: Buffer[] = [pad(t.length)];
  const own = Buffer.alloc(12);
  w16(own, 0, SOFTWARE_TAG);
  w16(own, 2, ASCII);
  w32(own, 4, text.length);
  if (text.length <= 4) text.copy(own, 8);
  else {
    w32(own, 8, textAt);
    tail.push(text, pad(text.length));
  }
  entries.push(own);
  entries.sort((a, b) => (le ? a.readUInt16LE(0) - b.readUInt16LE(0) : a.readUInt16BE(0) - b.readUInt16BE(0)));
  const table = Buffer.alloc(2 + 12 * entries.length + 4);
  w16(table, 0, entries.length);
  entries.forEach((e, i) => e.copy(table, 2 + 12 * i));
  const tableAt = textAt + (text.length <= 4 ? 0 : text.length + (text.length % 2));
  t.fill(0, ifd0At, ifd0.next + 4);
  w32(t, 4, tableAt);
  tail.push(table);

  const block = Buffer.concat([EXIF_HEADER, t, ...tail]);
  return block.length + 2 <= 0xffff ? block : null;
}

/** A JPEG with an Exif segment put in: after the JFIF one, if there is one, before the rest. */
export function withExifSegment(jpeg: Buffer, exif: Buffer): Buffer {
  const at = jpeg[2] === 0xff && jpeg[3] === 0xe0 ? 4 + jpeg.readUInt16BE(4) : 2;
  const length = exif.length + 2;
  return Buffer.concat([jpeg.subarray(0, at), Buffer.from([0xff, 0xe1, length >> 8, length & 0xff]), exif, jpeg.subarray(at)]);
}
