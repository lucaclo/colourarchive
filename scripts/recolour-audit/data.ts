// What the audit grades: the archive's own photos and boards, and Huedini's
// pairs, all read from the data folder at run time. Nothing here names a photo:
// the repo is public, so which photos are graded is decided here by a rule, or
// given on the command line, or kept in `<data>/.archive/recolour-bench/`.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { DATA_ROOT, INSPIRATION_MANIFEST, PHOTOS_DIR, ROOT, STORE_PATH } from '../../src/lib/paths.ts';
import type * as Grade from '../../src/lib/recolour/grade.ts';
import { linearToOklab, srgbDecode, type GradeParams, type PaletteSwatch } from '../../src/lib/recolour/grade.ts';

/** The grade module measured: the repo's grade.ts, or another copy given with `--grade`. */
export type GradeModule = typeof Grade;

/** What a check is given, from the command line. */
export interface Ctx {
  G: GradeModule;
  /** `--params`, over the grade's defaults. */
  params: Partial<GradeParams>;
  /** halo, bench: `--looks`, else one look of `--params`. */
  looks: [string, Partial<GradeParams>][];
  /** After the check's name: a board, or boards. */
  positional: string[];
  photos?: string[];
  photo?: string;
  only?: number;
  n?: number;
  stride?: number;
  lmin?: number;
  quiet: boolean;
}

/** A limit broken, as the line to print: the number as printed decides, so 2.50 passes a limit of 2.5. */
export function overLimit(label: string, value: number, limit: number): string[] {
  return Number(value.toFixed(2)) > limit ? [`${label} ${value.toFixed(2)} > ${limit}`] : [];
}

export const tilde = (p: string) => p.replace(os.homedir(), '~');

export function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

/** `<data>/.archive/recolour-bench/`: Huedini's pairs (`hd/`) and the kept photo list (`photos.json`). */
export function benchDir(): string {
  if (!DATA_ROOT) fail('No archive: set COLOUR_ARCHIVE_DATA.');
  return path.join(DATA_ROOT, '.archive', 'recolour-bench');
}
const keptListPath = () => path.join(benchDir(), 'photos.json');
export const pairsDir = () => path.join(benchDir(), 'hd');

/** Where the pairs were made and kept before W1 (git-ignored, gone after a clean install). */
export const OLD_PAIRS_DIR = path.join(ROOT, 'node_modules', '.cache', 'recolour', 'hd');

/** The inspiration board's palettes, in the manifest's order: a board is its index here. */
export function readBoards(): PaletteSwatch[][] {
  if (!fs.existsSync(INSPIRATION_MANIFEST)) fail(`No inspiration manifest at ${tilde(INSPIRATION_MANIFEST)}.`);
  const insp = JSON.parse(fs.readFileSync(INSPIRATION_MANIFEST, 'utf8')) as { chapters: { photos: { palette?: PaletteSwatch[] }[] }[] };
  return insp.chapters.flatMap((c) => c.photos).flatMap((p) => (p.palette?.length ? [p.palette] : []));
}

/** A board's palette by index, or a clear stop. */
export function boardAt(boards: PaletteSwatch[][], index: number): PaletteSwatch[] {
  if (!Number.isInteger(index) || index < 0 || index >= boards.length) fail(`board: 0 to ${boards.length - 1} (the inspiration board has ${boards.length} with a palette)`);
  return boards[index];
}

interface StorePhoto { id: string; filename: string }
let store: StorePhoto[] | null = null;
/** The archive's photos whose file is there, in the store's order. */
function storePhotos(): StorePhoto[] {
  if (store) return store;
  if (!fs.existsSync(STORE_PATH)) fail(`No photo store at ${tilde(STORE_PATH)}.`);
  const all = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8')) as StorePhoto[];
  store = all.filter((p) => p.id && p.filename && fs.existsSync(path.join(PHOTOS_DIR, p.filename)));
  return store;
}

function photoFile(id: string): string {
  const p = storePhotos().find((x) => x.id === id);
  if (!p) fail(`No photo ${id} in the archive (or its file is gone).`);
  return path.join(PHOTOS_DIR, p.filename);
}

export const idList = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);

interface KeptList { photos?: string[]; sun?: string }
function readKept(): KeptList | null {
  const file = keptListPath();
  if (!fs.existsSync(file)) return null;
  let raw: unknown;
  try { raw = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { fail(`${tilde(file)}: not JSON ({ "photos": [ids], "sun": id })`); }
  const k = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const photos = Array.isArray(k.photos) && k.photos.every((x) => typeof x === 'string') ? (k.photos as string[]) : undefined;
  return { photos, sun: typeof k.sun === 'string' ? k.sun : undefined };
}

/** 64 px on the long side, encoded sRGB 0–1: the sample the sheet grades with. */
export async function small64(file: string): Promise<Float32Array> {
  const { data } = await sharp(file).rotate().resize(64, 64, { fit: 'inside' }).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
  return Float32Array.from(data, (v) => v / 255);
}

interface Measure { file: string; colourful: number; bright: number }
let measured: Measure[] | null = null;
/** Every archive photo at 64 px: Hasler–Süsstrunk colourfulness, and its share of bright coloured pixels. */
async function measureAll(): Promise<Measure[]> {
  if (measured) return measured;
  const out: Measure[] = [];
  const lab = new Float64Array(3);
  for (const p of storePhotos()) {
    const file = path.join(PHOTOS_DIR, p.filename);
    let px: Float32Array;
    try { px = await small64(file); } catch { continue; }
    let srg = 0, syb = 0, srg2 = 0, syb2 = 0, bright = 0;
    const n = px.length / 3;
    for (let i = 0; i < px.length; i += 3) {
      const r = px[i] * 255, g = px[i + 1] * 255, b = px[i + 2] * 255;
      const rg = r - g, yb = 0.5 * (r + g) - b;
      srg += rg; syb += yb; srg2 += rg * rg; syb2 += yb * yb;
      linearToOklab(srgbDecode(px[i]), srgbDecode(px[i + 1]), srgbDecode(px[i + 2]), lab);
      if (lab[0] >= 0.6 && Math.hypot(lab[1], lab[2]) >= 0.04) bright++;
    }
    const mrg = srg / n, myb = syb / n;
    out.push({ file, colourful: Math.sqrt(srg2 / n - mrg * mrg + syb2 / n - myb * myb) + 0.3 * Math.hypot(mrg, myb), bright: bright / n });
  }
  if (!out.length) fail(`No photos to read in ${tilde(PHOTOS_DIR)}.`);
  measured = out;
  return out;
}

export interface Chosen { files: string[]; from: string }

/**
 * The photos a check grades, in order: `--photos` as given; else the first
 * `count` of the kept list; else the archive's `count` most colourful.
 */
export async function choosePhotos(explicit: string[] | undefined, count: number): Promise<Chosen> {
  if (explicit?.length) return { files: explicit.map(photoFile), from: '--photos' };
  const kept = readKept()?.photos;
  if (kept?.length) {
    const ids = kept.slice(0, count);
    return { files: ids.map(photoFile), from: `the first ${ids.length} of ${tilde(keptListPath())}` };
  }
  const best = [...(await measureAll())].sort((a, b) => b.colourful - a.colourful).slice(0, count);
  return { files: best.map((m) => m.file), from: `the ${best.length} most colourful in the archive` };
}

/**
 * The photo halo and lime look at round the sun: `--photo`; else the kept
 * list's `sun`; else the archive's photo with the largest share of bright
 * coloured pixels (OKLab L ≥ 0.6, C ≥ 0.04, the ones halo measures).
 */
export async function chooseSun(explicit: string | undefined): Promise<Chosen> {
  if (explicit) return { files: [photoFile(explicit)], from: '--photo' };
  const kept = readKept()?.sun;
  if (kept) return { files: [photoFile(kept)], from: `"sun" in ${tilde(keptListPath())}` };
  const best = [...(await measureAll())].sort((a, b) => b.bright - a.bright)[0];
  return { files: [best.file], from: 'the archive\'s photo with the most bright coloured pixels' };
}

/**
 * keep-bench: copy Huedini's pairs into the data folder, where a clean install
 * can't delete them; with `--photos` (and `--sun`), keep the photo list too.
 */
export function keepBench(from: string, photos: string[] | undefined, sun: string | undefined): void {
  if (!fs.existsSync(path.join(from, 'man-pairs.json'))) fail(`No Huedini pairs in ${tilde(from)} (man-pairs.json and the rest). Give --from <folder>.`);
  const to = pairsDir();
  fs.mkdirSync(to, { recursive: true });
  fs.cpSync(from, to, { recursive: true });
  let files = 0, bytes = 0;
  const walk = (d: string) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else { files++; bytes += fs.statSync(p).size; } } };
  walk(to);
  console.log(`Huedini's pairs: ${files} files, ${(bytes / 1e6).toFixed(1)} MB in ${tilde(to)}`);
  if (photos?.length || sun) {
    if (!photos?.length) fail('--sun needs --photos too (the list is written whole).');
    for (const id of [...photos, ...(sun ? [sun] : [])]) photoFile(id);
    fs.writeFileSync(keptListPath(), JSON.stringify({ photos, ...(sun ? { sun } : {}) }, null, 2) + '\n');
    console.log(`Photo list: ${photos.length} photos${sun ? ' and the sun photo' : ''} in ${tilde(keptListPath())}`);
  }
}
