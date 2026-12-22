// Issue #122: the one list of camera RAW extensions. Upload, the iCloud inbox
// and the inspiration board refuse these; Match and Recolour's import decode
// them on the Mac, and Match refuses them in the browser. isRawBytes catches a
// RAW whose name says otherwise. Kept free of node-only imports so the browser
// bundle and the server both read it, and the lists can't drift apart again.

/** Camera RAW extensions, lower case, without the dot. */
export const RAW_EXTENSIONS: readonly string[] = [
  'arw', 'srf', 'sr2', 'axr', // Sony
  'cr2', 'cr3', 'crw', // Canon
  'nef', 'nrw', 'nefx', // Nikon
  'raf', // Fuji
  'orf', // Olympus
  'rw2', // Panasonic
  'pef', // Pentax
  'dng', // Adobe
  'x3f', // Sigma
  'erf', 'dcr', 'mrw', 'mos', 'rwl', 'iiq', 'srw', '3fr', 'fff', 'dxo', 'raw',
];

const RAW_SET = new Set(RAW_EXTENSIONS);

/** Whether a file name (or path) ends in a camera RAW extension, any case. */
export function isRawFilename(name: string): boolean {
  const base = name.slice(Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\')) + 1);
  const dot = base.lastIndexOf('.');
  return dot > 0 && RAW_SET.has(base.slice(dot + 1).toLowerCase());
}

const DNG_VERSION = 50706;
const NEW_SUBFILE_TYPE = 254;
const MAKE = 271;

/** A TIFF-based RAW's extension by the Make in its first directory: macOS sips opens an ARW only when it's called .arw. */
const BY_MAKE: readonly (readonly [string, string])[] = [
  ['SONY', 'arw'], ['NIKON', 'nef'], ['PENTAX', 'pef'], ['RICOH', 'pef'], ['SAMSUNG', 'srw'], ['CANON', 'cr2'],
];

/**
 * What a file's bytes say it is, whatever its name says: a camera RAW's usual
 * extension ('dng', 'arw', 'cr3', …; 'raw' for a make not listed), or null for
 * anything else. A DNG renamed .jpeg opens in sharp as a TIFF, and the page
 * sharp reads is its 160 px thumbnail, so a name alone let one in as a tiny,
 * blurred photo. TIFF-based RAWs (DNG, ARW, NEF, CR2, PEF, …) by their first
 * directory: a DNGVersion tag, Canon's whole CR2 mark, or a first page marked
 * reduced-resolution (the picture is elsewhere in the file). CR3 and RAF by
 * their headers.
 */
export function rawKind(bytes: Uint8Array): string | null {
  const has = (at: number, text: string) =>
    bytes.length >= at + text.length && [...text].every((c, i) => bytes[at + i] === c.charCodeAt(0));
  if (has(0, 'FUJIFILMCCD-RAW')) return 'raf';
  if (has(4, 'ftypcrx ')) return 'cr3';
  const le = has(0, 'II*\0');
  if (!le && !has(0, 'MM\0*')) return null;
  if (bytes.length < 8) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ifd = view.getUint32(4, le);
  // "CR", version 2.0, and the first directory at 16, just after it: byte 8
  // alone is often an ordinary TIFF's first pixel (sharp writes pixels first).
  if (le && ifd === 16 && has(8, 'CR\x02\0')) return 'cr2';
  if (ifd < 8 || ifd + 2 > bytes.length) return null;
  const count = view.getUint16(ifd, le);
  let reduced = false;
  let make = '';
  for (let i = 0; i < count; i++) {
    const at = ifd + 2 + i * 12;
    if (at + 12 > bytes.length) break;
    const tag = view.getUint16(at, le);
    if (tag === DNG_VERSION) return 'dng';
    if (tag === NEW_SUBFILE_TYPE) {
      // A SHORT sits in the first two bytes of the value field, a LONG in all four.
      const value = view.getUint16(at + 2, le) === 3 ? view.getUint16(at + 8, le) : view.getUint32(at + 8, le);
      reduced = (value & 1) === 1;
    } else if (tag === MAKE) {
      const n = Math.min(view.getUint32(at + 4, le), 64);
      const from = n <= 4 ? at + 8 : view.getUint32(at + 8, le);
      if (from + n <= bytes.length) make = String.fromCharCode(...bytes.subarray(from, from + n)).replace(/\0.*$/s, '');
    }
  }
  if (!reduced) return null;
  return BY_MAKE.find(([m]) => make.toUpperCase().startsWith(m))?.[1] ?? 'raw';
}

/** Whether a file's bytes are a camera RAW, whatever its name says (rawKind). */
export const isRawBytes = (bytes: Uint8Array): boolean => rawKind(bytes) !== null;

/**
 * The extension to decode a RAW under, with its dot, or null when the file is
 * no RAW by its name or its bytes. The name's own when it is a RAW's ('.ARW'
 * as '.arw'); else what the bytes say ('.dng' for a DNG called .jpeg): macOS
 * sips reads a RAW by its extension and keeps to the thumbnail, or fails, under
 * another.
 */
export function rawExtension(filename: string, bytes: Uint8Array): string | null {
  if (isRawFilename(filename)) return `.${filename.slice(filename.lastIndexOf('.') + 1).toLowerCase()}`;
  const kind = rawKind(bytes);
  return kind && `.${kind}`;
}

/** A file name without its folder or extension: 'DSC01234' for '/a/DSC01234.ARW'. */
function stemOf(name: string): string {
  const base = name.slice(Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\')) + 1);
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(0, dot) : base;
}

/** The pictures a RAW can be the source of: what Add & remove takes in. */
const PICTURE = /\.(jpe?g|png|tiff?|webp|avif|heic|heif|gif)$/i;

/** A stem as ingest.ts's slugName saves it, lower case: the key two names pair on. */
const pairKey = (stem: string) =>
  stem.normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^a-zA-Z0-9-_]+/g, '-').slice(0, 60).toLowerCase();

/**
 * U3: a RAW and its JPEG are one photo. For each name in a batch, the name of
 * the photo a RAW belongs to: a picture of the same stem in the same batch
 * first, else a photo already in the archive (`archiveStems`, as photoStem
 * gives them). Case never matters. `undefined` for anything that isn't a RAW,
 * and for a RAW with no partner, which is refused as before. Stems are
 * compared as the archive saves them (slugName: accents folded, spaces and
 * other marks to '-'), so 'café 1.ARW' finds an archived 'cafe-1'.
 */
export function pairRaws(names: string[], archiveStems: Iterable<string>): (string | undefined)[] {
  const inBatch = new Map<string, string>();
  for (const n of names) {
    if (!PICTURE.test(n) || isRawFilename(n)) continue;
    const stem = stemOf(n);
    if (!inBatch.has(pairKey(stem))) inBatch.set(pairKey(stem), stem);
  }
  const inArchive = new Map<string, string>();
  for (const s of archiveStems) if (!inArchive.has(pairKey(s))) inArchive.set(pairKey(s), s);
  return names.map((n) => {
    if (!isRawFilename(n)) return undefined;
    const key = pairKey(stemOf(n));
    return inBatch.get(key) ?? inArchive.get(key);
  });
}
