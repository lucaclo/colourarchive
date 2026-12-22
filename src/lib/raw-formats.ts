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

/**
 * Whether a file's bytes are a camera RAW, whatever its name says. A DNG
 * renamed .jpeg opens in sharp as a TIFF, and the page sharp reads is its
 * 160 px thumbnail, so a name alone let one in as a tiny, blurred photo.
 * TIFF-based RAWs (DNG, ARW, NEF, CR2, PEF, …) by their first directory: a
 * DNGVersion tag, Canon's "CR" mark, or a first page marked reduced-resolution
 * (the picture is elsewhere in the file). CR3 and RAF by their headers.
 */
export function isRawBytes(bytes: Uint8Array): boolean {
  const has = (at: number, text: string) =>
    bytes.length >= at + text.length && [...text].every((c, i) => bytes[at + i] === c.charCodeAt(0));
  if (has(0, 'FUJIFILMCCD-RAW') || has(4, 'ftypcrx ')) return true;
  const le = has(0, 'II*\0');
  if (!le && !has(0, 'MM\0*')) return false;
  if (has(8, 'CR')) return true;
  if (bytes.length < 8) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ifd = view.getUint32(4, le);
  if (ifd < 8 || ifd + 2 > bytes.length) return false;
  const count = view.getUint16(ifd, le);
  for (let i = 0; i < count; i++) {
    const at = ifd + 2 + i * 12;
    if (at + 12 > bytes.length) break;
    const tag = view.getUint16(at, le);
    if (tag === DNG_VERSION) return true;
    if (tag === NEW_SUBFILE_TYPE) {
      // A SHORT sits in the first two bytes of the value field, a LONG in all four.
      const value = view.getUint16(at + 2, le) === 3 ? view.getUint16(at + 8, le) : view.getUint32(at + 8, le);
      if (value & 1) return true;
    }
  }
  return false;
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
