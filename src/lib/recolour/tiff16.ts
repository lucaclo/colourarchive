import sharp from 'sharp';

// 16-bit RGB TIFFs, for `npm run lut:check` (#228): its test chart, and the
// renders of that chart DaVinci Resolve and ffmpeg give back.
//
// sharp 0.34 won't write 16 bits to a TIFF (`.tiff()` makes 8), so the chart is
// written here: baseline TIFF, little-endian, uncompressed, RGB, 16 bits a
// sample, one strip. Reading goes through sharp, so a render that is
// LZW-compressed, carries alpha or is 8-bit reads too. No colour profile is
// applied either way: the numbers in the file are the numbers compared.

const ENTRY = 12;
const SHORT = 3;
const LONG = 4;
const RATIONAL = 5;

/** A baseline TIFF of `rgb` (width × height × 3 values, 0–65535, red first, rows from the top). */
export function writeTiff16(width: number, height: number, rgb: Uint16Array): Buffer {
  if (!(width > 0 && height > 0) || rgb.length !== width * height * 3) {
    throw new Error(`${rgb.length} values for ${width}×${height} RGB`);
  }
  const tags: [tag: number, type: number, count: number, value: number][] = [];
  const COUNT = 13;
  const ifdAt = 8;
  const bitsAt = ifdAt + 2 + COUNT * ENTRY + 4;
  const xResAt = bitsAt + 6;
  const yResAt = xResAt + 8;
  const dataAt = yResAt + 8;
  const bytes = width * height * 6;
  tags.push(
    [256, LONG, 1, width], // ImageWidth
    [257, LONG, 1, height], // ImageLength
    [258, SHORT, 3, bitsAt], // BitsPerSample: 16, 16, 16, at bitsAt
    [259, SHORT, 1, 1], // Compression: none
    [262, SHORT, 1, 2], // PhotometricInterpretation: RGB
    [273, LONG, 1, dataAt], // StripOffsets
    [277, SHORT, 1, 3], // SamplesPerPixel
    [278, LONG, 1, height], // RowsPerStrip: the whole picture
    [279, LONG, 1, bytes], // StripByteCounts
    [282, RATIONAL, 1, xResAt], // XResolution: 72
    [283, RATIONAL, 1, yResAt], // YResolution: 72
    [284, SHORT, 1, 1], // PlanarConfiguration: RGBRGB…
    [296, SHORT, 1, 2], // ResolutionUnit: inch
  );
  if (tags.length !== COUNT) throw new Error('TIFF tag count');

  const buf = Buffer.alloc(dataAt + bytes);
  buf.write('II', 0, 'latin1');
  buf.writeUInt16LE(42, 2);
  buf.writeUInt32LE(ifdAt, 4);
  buf.writeUInt16LE(COUNT, ifdAt);
  tags.forEach(([tag, type, count, value], i) => {
    const at = ifdAt + 2 + i * ENTRY;
    buf.writeUInt16LE(tag, at);
    buf.writeUInt16LE(type, at + 2);
    buf.writeUInt32LE(count, at + 4);
    // A single SHORT sits in the first two bytes of the value field.
    if (type === SHORT && count === 1) buf.writeUInt16LE(value, at + 8);
    else buf.writeUInt32LE(value, at + 8);
  });
  buf.writeUInt32LE(0, ifdAt + 2 + COUNT * ENTRY); // no next IFD
  for (let c = 0; c < 3; c++) buf.writeUInt16LE(16, bitsAt + c * 2);
  for (const at of [xResAt, yResAt]) {
    buf.writeUInt32LE(72, at);
    buf.writeUInt32LE(1, at + 4);
  }
  for (let i = 0; i < rgb.length; i++) buf.writeUInt16LE(rgb[i], dataAt + i * 2);
  return buf;
}

/**
 * A TIFF's RGB as 16-bit values, alpha dropped, the ICC profile ignored. An
 * 8-bit file is widened by 257, so its white is 65535. A 16-bit file needs
 * `toColourspace('rgb16')`: without it sharp 0.34 makes 8-bit sRGB first and
 * `.raw({ depth: 'ushort' })` hands back 0–255.
 */
export async function readTiff16(file: string | Buffer): Promise<{ width: number; height: number; rgb: Uint16Array }> {
  const image = sharp(file, { failOn: 'none', ignoreIcc: true });
  const meta = await image.metadata();
  if (meta.depth !== 'uchar' && meta.depth !== 'ushort') throw new Error(`Can’t read a ${meta.depth ?? 'unknown'}-depth TIFF`);
  const deep = meta.depth === 'ushort';
  const { data, info } = await (deep ? image.removeAlpha().toColourspace('rgb16').raw({ depth: 'ushort' }) : image.removeAlpha().raw())
    .toBuffer({ resolveWithObject: true });
  if (info.channels !== 3) throw new Error(`${info.channels} channels, not RGB`);
  const n = info.width * info.height * 3;
  const rgb = new Uint16Array(n);
  if (deep) {
    for (let i = 0; i < n; i++) rgb[i] = data.readUInt16LE(i * 2);
  } else {
    for (let i = 0; i < n; i++) rgb[i] = data[i] * 257;
  }
  return { width: info.width, height: info.height, rgb };
}
