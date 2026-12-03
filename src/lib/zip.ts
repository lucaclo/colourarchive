/**
 * A zip, stored uncompressed.
 *
 * For a batch of Lightroom presets: each is a few kilobytes of XML, so
 * compression would save little, and Lightroom imports a .zip of .xmp files
 * in one go on the iPad as on the Mac. And for saved photos (zipParts), which
 * are JPEGs and compressed already. Hand-written for the same reason the
 * PDF writers are: the format needed here is a page of code, not a dependency.
 */

const enc = new TextEncoder();

let table: Uint32Array | null = null;
export function crc32(bytes: Uint8Array): number {
  if (!table) {
    table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (const b of bytes) crc = table[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** MS-DOS date and time, which is what zip stores. */
function dosTime(d: Date): { time: number; date: number } {
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

/** The header before a file's data, and the one for the list at the end of the zip. */
function headers(name: string, data: Uint8Array, offset: number, now: Date): { local: Uint8Array; central: Uint8Array } {
  const { time, date } = dosTime(now);
  const nameBytes = enc.encode(name);
  const crc = crc32(data);

  const local = new Uint8Array(30 + nameBytes.length);
  const lv = new DataView(local.buffer);
  lv.setUint32(0, 0x04034b50, true);
  lv.setUint16(4, 20, true); // version needed
  lv.setUint16(6, 0x0800, true); // UTF-8 names
  lv.setUint16(8, 0, true); // stored
  lv.setUint16(10, time, true);
  lv.setUint16(12, date, true);
  lv.setUint32(14, crc, true);
  lv.setUint32(18, data.length, true);
  lv.setUint32(22, data.length, true);
  lv.setUint16(26, nameBytes.length, true);
  local.set(nameBytes, 30);

  const central = new Uint8Array(46 + nameBytes.length);
  const cv = new DataView(central.buffer);
  cv.setUint32(0, 0x02014b50, true);
  cv.setUint16(4, 20, true);
  cv.setUint16(6, 20, true);
  cv.setUint16(8, 0x0800, true);
  cv.setUint16(10, 0, true);
  cv.setUint16(12, time, true);
  cv.setUint16(14, date, true);
  cv.setUint32(16, crc, true);
  cv.setUint32(20, data.length, true);
  cv.setUint32(24, data.length, true);
  cv.setUint16(28, nameBytes.length, true);
  cv.setUint32(42, offset, true);
  central.set(nameBytes, 46);
  return { local, central };
}

function ending(centrals: Uint8Array[], offset: number): Uint8Array {
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, centrals.length, true);
  ev.setUint16(10, centrals.length, true);
  ev.setUint32(12, centrals.reduce((n, c) => n + c.length, 0), true);
  ev.setUint32(16, offset, true);
  return end;
}

/** Two photos can share a name; Lightroom would import only one of them. */
function uniqueNames() {
  const seen = new Set<string>();
  return (wanted: string) => {
    let name = wanted;
    for (let i = 2; seen.has(name); i++) name = wanted.replace(/(\.[^.]+)?$/, ` ${i}$1`);
    seen.add(name);
    return name;
  };
}

export function zipFiles(files: { name: string; data: string | Uint8Array }[], now = new Date()): Uint8Array<ArrayBuffer> {
  const unique = uniqueNames();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const f of files) {
    const data = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
    const { local, central } = headers(unique(f.name), data, offset, now);
    locals.push(local, data);
    centrals.push(central);
    offset += local.length + data.length;
  }
  const parts = [...locals, ...centrals, ending(centrals, offset)];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
}

/** The same zip in pieces, each file made as its turn comes: an album of photos is hundreds of megabytes. */
export async function* zipParts(files: { name: string; data: () => Promise<Uint8Array> }[], now = new Date()): AsyncGenerator<Uint8Array> {
  const unique = uniqueNames();
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const f of files) {
    const data = await f.data();
    const { local, central } = headers(unique(f.name), data, offset, now);
    yield local;
    yield data;
    centrals.push(central);
    offset += local.length + data.length;
    if (offset > 0xffffffff) throw new Error('over 4 GB, which a plain zip can’t hold');
  }
  yield* centrals;
  yield ending(centrals, offset);
}
