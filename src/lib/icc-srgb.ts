/**
 * An sRGB (IEC 61966-2.1) ICC profile, version 2, built here rather than
 * shipped as a file: PDF/X-3:2002 is PDF 1.3, which reads only version 2
 * profiles, and the one libvips carries is version 4 (#170). A matrix/TRC
 * display profile is fully set by the standard: the D50-adapted primaries the
 * ICC publishes for sRGB, the D50 white, and the sRGB tone curve, here as a
 * 1024-entry table (version 2 has no parametric curves).
 */

const PRIMARIES = {
  r: [0.436066, 0.222488, 0.013916],
  g: [0.385147, 0.716873, 0.097076],
  b: [0.143066, 0.060608, 0.714096],
} as const;
const D50 = [0.9642, 1.0, 0.8249] as const;
const CURVE_POINTS = 1024;

const s15f16 = (v: number) => Math.round(v * 65536);

function xyzTag(xyz: readonly number[]): Buffer {
  const b = Buffer.alloc(20);
  b.write('XYZ ', 0, 'latin1');
  xyz.forEach((v, i) => b.writeInt32BE(s15f16(v), 8 + i * 4));
  return b;
}

function curveTag(): Buffer {
  const b = Buffer.alloc(12 + CURVE_POINTS * 2);
  b.write('curv', 0, 'latin1');
  b.writeUInt32BE(CURVE_POINTS, 8);
  for (let i = 0; i < CURVE_POINTS; i++) {
    const v = i / (CURVE_POINTS - 1);
    const lin = v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    b.writeUInt16BE(Math.round(lin * 65535), 12 + i * 2);
  }
  return b;
}

/** textDescriptionType: ASCII, then empty Unicode and Macintosh script parts. */
function descTag(text: string): Buffer {
  const ascii = Buffer.from(`${text}\0`, 'latin1');
  const b = Buffer.alloc(12 + ascii.length + 8 + 3 + 67);
  b.write('desc', 0, 'latin1');
  b.writeUInt32BE(ascii.length, 8);
  ascii.copy(b, 12);
  return b;
}

function textTag(text: string): Buffer {
  const ascii = Buffer.from(`${text}\0`, 'latin1');
  const b = Buffer.alloc(8 + ascii.length);
  b.write('text', 0, 'latin1');
  ascii.copy(b, 8);
  return b;
}

const pad4 = (b: Buffer) => (b.length % 4 ? Buffer.concat([b, Buffer.alloc(4 - (b.length % 4))]) : b);

let cached: Buffer | null = null;

/** The profile's bytes; the same every call. */
export function srgbIccV2(): Buffer {
  if (cached) return cached;
  const curve = pad4(curveTag());
  const tags: [string, Buffer][] = [
    ['desc', pad4(descTag('sRGB IEC61966-2.1'))],
    ['cprt', pad4(textTag('No copyright, use freely'))],
    ['wtpt', xyzTag(D50)],
    ['rXYZ', xyzTag(PRIMARIES.r)],
    ['gXYZ', xyzTag(PRIMARIES.g)],
    ['bXYZ', xyzTag(PRIMARIES.b)],
    ['rTRC', curve],
    ['gTRC', curve], // the three curves share one table
    ['bTRC', curve],
  ];
  const table = Buffer.alloc(4 + tags.length * 12);
  table.writeUInt32BE(tags.length, 0);
  const bodies: Buffer[] = [];
  const at = new Map<Buffer, number>();
  let offset = 128 + table.length;
  tags.forEach(([sig, data], i) => {
    if (!at.has(data)) {
      at.set(data, offset);
      bodies.push(data);
      offset += data.length;
    }
    table.write(sig, 4 + i * 12, 'latin1');
    table.writeUInt32BE(at.get(data)!, 8 + i * 12);
    table.writeUInt32BE(data.length, 12 + i * 12);
  });
  const header = Buffer.alloc(128);
  header.writeUInt32BE(offset, 0);
  header.writeUInt32BE(0x02100000, 8); // version 2.1
  header.write('mntr', 12, 'latin1');
  header.write('RGB ', 16, 'latin1');
  header.write('XYZ ', 20, 'latin1');
  [2026, 11, 24, 0, 0, 0].forEach((v, i) => header.writeUInt16BE(v, 24 + i * 2));
  header.write('acsp', 36, 'latin1');
  D50.forEach((v, i) => header.writeInt32BE(s15f16(v), 68 + i * 4));
  cached = Buffer.concat([header, table, ...bodies]);
  return cached;
}
