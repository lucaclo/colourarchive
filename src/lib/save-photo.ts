/**
 * A photo to keep or to send (#192): the original at full size, as a JPEG, with
 * its colour profile and without its location.
 *
 * A JPEG original is copied, not made again, so it loses nothing: only its
 * metadata is rewritten. The camera, the lens and the date stay (Photos sorts by
 * them). What can hold a place goes: the GPS tags, the camera's private notes,
 * XMP and IPTC, comments, and the second pictures a phone puts after the first
 * one, which carry tags of their own. Anything else is converted by sharp.
 */
import sharp from 'sharp';

export async function savedJpeg(original: Uint8Array): Promise<Uint8Array> {
  if (original[0] === 0xff && original[1] === 0xd8) {
    try {
      return withoutPlace(original);
    } catch (err) {
      console.warn('[save] its metadata can’t be read; making the JPEG again without any', err);
      return encoded(original, false);
    }
  }
  return withoutPlace(await encoded(original, true));
}

async function encoded(original: Uint8Array, exif: boolean): Promise<Uint8Array> {
  const image = sharp(original).autoOrient().flatten({ background: '#fff' }).keepIccProfile();
  if (exif) image.keepExif();
  return image.jpeg({ quality: 95, chromaSubsampling: '4:4:4' }).toBuffer();
}

// --- JPEG ---------------------------------------------------------------------

const starts = (seg: Uint8Array, text: string) => [...text].every((c, i) => seg[4 + i] === c.charCodeAt(0));

/** The same picture, byte for byte, without anything that can say where it was taken. */
export function withoutPlace(jpeg: Uint8Array): Uint8Array {
  const view = new DataView(jpeg.buffer, jpeg.byteOffset, jpeg.byteLength);
  const keep: Uint8Array[] = [jpeg.subarray(0, 2)];
  let at = 2;
  for (;;) {
    while (jpeg[at] === 0xff && jpeg[at + 1] === 0xff) at++;
    if (jpeg[at] !== 0xff) throw new Error(`no marker at ${at}`);
    const marker = jpeg[at + 1];
    if (marker === 0xda) break; // the picture itself
    const next = at + 2 + view.getUint16(at + 2);
    const seg = jpeg.subarray(at, next);
    if (marker === 0xe1) {
      if (starts(seg, 'Exif\0\0')) keep.push(withoutGps(seg));
    } else if (marker === 0xe2 ? starts(seg, 'ICC_PROFILE\0') : marker === 0xe0 || marker === 0xee || (marker !== 0xfe && (marker & 0xf0) !== 0xe0)) {
      keep.push(seg); // the profile, JFIF, Adobe's colour transform, and the tables
    }
    at = next;
  }
  keep.push(jpeg.subarray(at, endOf(jpeg, view, at)));
  return Buffer.concat(keep);
}

/** Where the picture that starts at `at` ends: after its last scan's end marker. */
function endOf(jpeg: Uint8Array, view: DataView, at: number): number {
  while (at < jpeg.length) {
    at += 2 + view.getUint16(at + 2); // past this segment, into the scan it heads or on to the next
    for (;;) {
      at = jpeg.indexOf(0xff, at);
      if (at < 0 || at + 1 >= jpeg.length) return jpeg.length; // cut short: keep what there is
      const m = jpeg[at + 1];
      if (m === 0xd9) return at + 2;
      if (m === 0xff) { at += 1; continue; }
      if (m !== 0x00 && (m < 0xd0 || m > 0xd7)) break; // between scans of a progressive JPEG
      at += 2;
    }
  }
  return jpeg.length;
}

// --- Exif ---------------------------------------------------------------------

const GPS = 0x8825;
const EXIF = 0x8769;
const MAKER_NOTE = 0x927c;
const SIZE = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8, 4];

/** An Exif segment with its GPS tags and the camera's private notes taken out and blanked. */
function withoutGps(segment: Uint8Array): Uint8Array {
  const seg = new Uint8Array(segment); // a copy: a Buffer's slice() isn't one
  const t = seg.subarray(10); // offsets count from the TIFF header
  const v = new DataView(t.buffer, t.byteOffset, t.byteLength);
  const le = v.getUint16(0) === 0x4949;
  const u16 = (o: number) => v.getUint16(o, le);
  const u32 = (o: number) => v.getUint32(o, le);

  const entries = (ifd: number) => Array.from({ length: u16(ifd) }, (_, i) => ifd + 2 + 12 * i);
  const find = (ifd: number, tag: number) => entries(ifd).find((e) => u16(e) === tag);
  /** Blank a tag's value, where it doesn't fit in the entry itself. */
  const blank = (e: number) => {
    const size = (SIZE[u16(e + 2)] ?? 1) * u32(e + 4);
    if (size > 4) t.fill(0, u32(e + 8), u32(e + 8) + size);
  };
  const remove = (ifd: number, tag: number) => {
    const e = find(ifd, tag);
    if (e === undefined) return;
    if (tag === GPS) {
      const gps = u32(e + 8);
      const tags = entries(gps);
      tags.forEach(blank);
      t.fill(0, gps, gps + 2 + 12 * tags.length + 4);
    } else blank(e);
    const n = u16(ifd);
    const end = ifd + 2 + 12 * n + 4;
    t.copyWithin(e, e + 12, end);
    t.fill(0, end - 12, end);
    v.setUint16(ifd, n - 1, le);
  };

  // The photo's own tags, then its thumbnail's.
  for (let ifd = u32(4), n = 0; ifd && n < 4; n++) {
    remove(ifd, GPS);
    const exif = find(ifd, EXIF);
    if (exif !== undefined) remove(u32(exif + 8), MAKER_NOTE);
    ifd = u32(ifd + 2 + 12 * u16(ifd));
  }
  return seg;
}

// --- Names --------------------------------------------------------------------

/** "DSC01234.jpg": the name it was given, without the id the archive adds. */
export function savedName(photo: { id: string; filename: string }): string {
  return `${photo.filename.replace(`.${photo.id}`, '').replace(/\.[^.]+$/, '')}.jpg`;
}

/** Numbered, so a folder of them keeps the order they were shown in: "03 DSC01234.jpg". */
export function numbered(names: string[]): string[] {
  const width = Math.max(2, String(names.length).length);
  return names.map((n, i) => `${String(i + 1).padStart(width, '0')} ${n}`);
}
