// Tests only: a minimal camera RAW, built byte by byte (the repo is public and
// holds no photos). Laid out as a camera's DNG is: the first page a black
// 160 × 120 thumbnail, marked reduced-resolution, the photo itself in a SubIFD,
// linear 16-bit RGB with a ramp left to right. sharp reads only the thumbnail;
// LibRaw decodes the photo. (macOS sips keeps to the thumbnail on this one,
// though it decodes a camera's own DNG at full size.)

type Entry = [tag: number, type: 1 | 2 | 3 | 4 | 5 | 10, values: number[] | string];

const BYTES = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 10: 8 } as const;

export const THUMB = { width: 160, height: 120 } as const;

/** A little-endian linear DNG of `width` × `height`, with a camera's 160 × 120 thumbnail first. */
export function fixtureDng(width: number, height: number): Buffer {
  const parts: Buffer[] = [];
  let at = 0;
  /** Appends, word-aligned; answers where it starts. */
  const put = (b: Buffer): number => {
    const start = at;
    parts.push(b);
    at += b.length;
    if (at % 2) { parts.push(Buffer.alloc(1)); at++; }
    return start;
  };
  const ifd = (entries: Entry[]): Buffer => {
    entries.sort((a, b) => a[0] - b[0]);
    const head = Buffer.alloc(2 + entries.length * 12 + 4);
    head.writeUInt16LE(entries.length, 0);
    const extra: Buffer[] = [];
    let extraAt = at + head.length;
    entries.forEach(([tag, type, values], i) => {
      const o = 2 + i * 12;
      let bytes: Buffer;
      if (typeof values === 'string') bytes = Buffer.from(`${values}\0`, 'latin1');
      else {
        bytes = Buffer.alloc(values.length * BYTES[type]);
        values.forEach((v, k) => {
          if (type === 1) bytes.writeUInt8(v, k);
          else if (type === 3) bytes.writeUInt16LE(v, k * 2);
          else if (type === 4) bytes.writeUInt32LE(v, k * 4);
          else if (type === 5) { bytes.writeUInt32LE(Math.round(v * 10000), k * 8); bytes.writeUInt32LE(10000, k * 8 + 4); }
          else { bytes.writeInt32LE(Math.round(v * 10000), k * 8); bytes.writeInt32LE(10000, k * 8 + 4); }
        });
      }
      head.writeUInt16LE(tag, o);
      head.writeUInt16LE(type, o + 2);
      head.writeUInt32LE(typeof values === 'string' ? bytes.length : values.length, o + 4);
      if (bytes.length <= 4) bytes.copy(head, o + 8);
      else {
        head.writeUInt32LE(extraAt, o + 8);
        const padded = bytes.length % 2 ? Buffer.concat([bytes, Buffer.alloc(1)]) : bytes;
        extra.push(padded);
        extraAt += padded.length;
      }
    });
    return Buffer.concat([head, ...extra]); // next IFD: 0
  };

  const header = Buffer.alloc(8);
  header.write('II', 0, 'latin1');
  header.writeUInt16LE(42, 2);
  put(header);
  const thumb = put(Buffer.alloc(THUMB.width * THUMB.height * 3));
  const photo = Buffer.alloc(width * height * 6);
  for (let i = 0; i < width * height * 3; i++) photo.writeUInt16LE(Math.round(0.25 * 65535 * ((Math.floor(i / 3) % width) / width)), i * 2);
  const photoAt = put(photo);
  const sub = put(ifd([
    [254, 4, [0]], [256, 4, [width]], [257, 4, [height]], [258, 3, [16, 16, 16]], [259, 3, [1]],
    [262, 3, [34892]], [273, 4, [photoAt]], [277, 3, [3]], [278, 4, [height]], [279, 4, [photo.length]], [284, 3, [1]],
    [50714, 4, [0]], [50717, 4, [65535]], [50719, 4, [0, 0]], [50720, 4, [width, height]],
  ]));
  const ifd0 = put(ifd([
    [254, 4, [1]], [256, 4, [THUMB.width]], [257, 4, [THUMB.height]], [258, 3, [8, 8, 8]], [259, 3, [1]], [262, 3, [2]],
    [271, 2, 'Colour Archive'], [272, 2, 'Test'],
    [273, 4, [thumb]], [274, 3, [1]], [277, 3, [3]], [278, 4, [THUMB.height]], [279, 4, [THUMB.width * THUMB.height * 3]], [284, 3, [1]],
    [330, 4, [sub]],
    [50706, 1, [1, 4, 0, 0]], [50707, 1, [1, 1, 0, 0]], [50708, 2, 'Colour Archive Test'],
    [50721, 10, [3.2406, -1.5372, -0.4986, -0.9689, 1.8758, 0.0415, 0.0557, -0.204, 1.057]],
    [50728, 5, [1, 1, 1]], [50778, 3, [21]],
  ]));
  const out = Buffer.concat(parts);
  out.writeUInt32LE(ifd0, 4);
  return out;
}

/** A bare TIFF header and one IFD0 entry, for the byte sniffing: `le` little-endian. */
export function tiffWithTag(tag: number, type: 3 | 4, value: number, le = true): Buffer {
  const b = Buffer.alloc(8 + 2 + 12 + 4);
  b.write(le ? 'II' : 'MM', 0, 'latin1');
  const u16 = (v: number, o: number) => (le ? b.writeUInt16LE(v, o) : b.writeUInt16BE(v, o));
  const u32 = (v: number, o: number) => (le ? b.writeUInt32LE(v, o) : b.writeUInt32BE(v, o));
  u16(42, 2);
  u32(8, 4);
  u16(1, 8);
  u16(tag, 10);
  u16(type, 12);
  u32(1, 14);
  if (type === 3) u16(value, 18);
  else u32(value, 18);
  return b;
}
