import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import timers from 'node:timers';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { MAX_UPLOAD_BYTES, TOO_BIG_MESSAGE } from '../ingest-batch';
import { decodeRaw } from '../match/decode';
import { rawExtension } from '../raw-formats';
import { RENDER_DIR_PREFIX, previewJpeg } from './render';

// A photo imported for one Recolour (#227): preview only, never added (D1). It
// lives in the Mac's temp folder, one folder per import named by its token,
// and never in the archive's data folder. The sheet forgets it when it closes;
// anything not used for two hours goes whenever an import is made, and on a
// sweep every ten minutes from the first request after the server starts, in
// case a sheet never said. The same sweep takes the Image's scratch folders
// (render.ts) that a crash left behind.
//
//   <tmp>/colour-archive-recolour/<token>/
//     photo.<format>   the file as sent (a HEIC: converted to TIFF by sips;
//                      a camera RAW: decoded to TIFF as Match decodes it)
//     preview.jpg      what /api/recolour/source answers
//     exif.bin         a HEIC's, a RAW's or a TIFF's Exif, which sharp doesn't read from a TIFF
//     meta.json        { name, width, height, photo, exif }

const run = promisify(execFile);

export const IMPORTS_DIR = path.join(os.tmpdir(), 'colour-archive-recolour');
export const IMPORT_MAX_AGE_MS = 2 * 60 * 60 * 1000;
export const SWEEP_EVERY_MS = 10 * 60 * 1000;
export const CANT_OPEN = 'Can’t open this file';

const TOKEN = /^[0-9a-f]{32}$/;
/** 32 lower-case hex characters: the only thing a token may be before it names a folder. */
export const isToken = (token: unknown): token is string => typeof token === 'string' && TOKEN.test(token);

/** What sharp reads here. HEIC comes in as 'heif' with HEVC inside, which sips decodes instead. */
const FORMATS = new Set(['jpeg', 'png', 'tiff', 'webp', 'heif']);

export class ImportRefused extends Error {
  constructor(message: string, readonly status: 413 | 415) {
    super(message);
  }
}

export interface Imported {
  token: string;
  /** The file's base name without its extension. */
  name: string;
  /** Upright. */
  width: number;
  height: number;
}

export interface ImportFiles extends Imported {
  /** The photo at full size, in a form sharp reads. */
  photo: string;
  preview: string;
  /** The original's Exif when sharp can't read it from `photo` (a HEIC's, a TIFF's), else undefined. */
  exif?: Buffer | null;
}

interface Meta {
  name: string;
  width: number;
  height: number;
  photo: string;
  exif: boolean;
}

/** The name the files made from it get: the base name, no extension, nothing unprintable. */
export function importName(filename: string): string {
  const base = path.basename(filename.replace(/\\/g, '/'));
  const stem = base.lastIndexOf('.') > 0 ? base.slice(0, base.lastIndexOf('.')) : base;
  const clean = [...stem].filter((c) => c.charCodeAt(0) > 0x1f && c !== '\u007f').join('').trim().slice(0, 120);
  return clean || 'Photo';
}

/**
 * Keep one photo for previewing. Refuses (ImportRefused) what is too big (413)
 * or isn't a picture this Mac can open (415). Sweeps old imports first.
 */
export async function saveImport(bytes: Buffer, filename: string, root = IMPORTS_DIR): Promise<Imported> {
  if (bytes.length > MAX_UPLOAD_BYTES) throw new ImportRefused(TOO_BIG_MESSAGE, 413);
  // A RAW by its name or by its bytes: a DNG renamed .jpeg reads in sharp as a
  // TIFF whose page is the 160 px thumbnail, and was previewed at that size.
  const rawExt = rawExtension(filename, bytes);
  const raw = rawExt !== null;
  await sweepImports(root).catch(() => {});
  const meta = raw ? null : await sharp(bytes).metadata().catch(() => null);
  if (!raw && (!meta?.format || !FORMATS.has(meta.format))) throw new ImportRefused(CANT_OPEN, 415);

  const token = randomBytes(16).toString('hex');
  const dir = path.join(root, token);
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  try {
    let photo: string;
    let exif: Buffer | null = null;
    if (raw || !meta) {
      // Full size, sRGB, upright: LibRaw, else sips (Match's decoder, one rule for RAWs).
      // Under the extension its bytes say: sips reads a DNG called .raw as its thumbnail.
      const src = path.join(dir, `upload${rawExt ?? '.raw'}`);
      photo = path.join(dir, 'photo.tiff');
      await fs.writeFile(src, bytes);
      await decodeRaw(src, photo).catch(() => { throw new ImportRefused(CANT_OPEN, 415); });
      exif = await sipsExif(src, dir);
      await fs.rm(src, { force: true });
    } else if (meta.format === 'heif' && meta.compression !== 'av1') {
      const heic = path.join(dir, 'upload.heic');
      photo = path.join(dir, 'photo.tiff');
      await fs.writeFile(heic, bytes);
      await run('sips', ['-s', 'format', 'tiff', heic, '--out', photo], { timeout: 180_000, maxBuffer: 1 << 24 })
        .catch(() => { throw new ImportRefused(CANT_OPEN, 415); });
      await fs.rm(heic, { force: true });
      exif = meta.exif ?? null;
    } else {
      photo = path.join(dir, `photo.${meta.format}`);
      await fs.writeFile(photo, bytes);
      if (meta.format === 'tiff' && !meta.exif) exif = await sipsExif(photo, dir);
    }
    const preview = await previewJpeg(photo).catch(() => { throw new ImportRefused(CANT_OPEN, 415); });
    const kept = await sharp(photo).metadata();
    const upright = kept.autoOrient ?? { width: kept.width ?? 0, height: kept.height ?? 0 };
    await fs.writeFile(path.join(dir, 'preview.jpg'), preview);
    if (exif) await fs.writeFile(path.join(dir, 'exif.bin'), exif);
    const saved: Meta = { name: importName(filename), width: upright.width, height: upright.height, photo: path.basename(photo), exif: !!exif };
    await fs.writeFile(path.join(dir, 'meta.json'), JSON.stringify(saved));
    return { token, name: saved.name, width: saved.width, height: saved.height };
  } catch (err) {
    await fs.rm(dir, { recursive: true, force: true });
    throw err;
  }
}

/**
 * A TIFF's or a RAW's Exif, which sharp (0.34) doesn't read: sips copies it
 * into a small JPEG, and sharp reads that one's. Null when sips can't; the
 * Image then says only Software, as before.
 */
async function sipsExif(file: string, dir: string): Promise<Buffer | null> {
  const small = path.join(dir, 'exif.jpg');
  try {
    await run('sips', ['-s', 'format', 'jpeg', '-Z', '64', file, '--out', small], { timeout: 180_000, maxBuffer: 1 << 24 });
    return (await sharp(small).metadata()).exif ?? null;
  } catch {
    return null;
  } finally {
    await fs.rm(small, { force: true });
  }
}

/** An import's files, or null for a token that isn't one or is gone. */
export async function openImport(token: string, root = IMPORTS_DIR): Promise<ImportFiles | null> {
  if (!isToken(token)) return null;
  const dir = path.join(root, token);
  let meta: Meta;
  try {
    meta = JSON.parse(await fs.readFile(path.join(dir, 'meta.json'), 'utf8'));
  } catch {
    return null;
  }
  if (path.basename(meta.photo) !== meta.photo) return null;
  // In use: the sweep ages an import from when it was last opened, so a sheet
  // left open a long while still exports.
  const now = new Date();
  await fs.utimes(dir, now, now).catch(() => {});
  return {
    token,
    name: meta.name,
    width: meta.width,
    height: meta.height,
    photo: path.join(dir, meta.photo),
    preview: path.join(dir, 'preview.jpg'),
    exif: meta.exif ? await fs.readFile(path.join(dir, 'exif.bin')).catch(() => null) : undefined,
  };
}

/** Delete an import. Fine when it is already gone. */
export async function forgetImport(token: string, root = IMPORTS_DIR): Promise<void> {
  if (!isToken(token)) throw new Error('Not an import token');
  await fs.rm(path.join(root, token), { recursive: true, force: true });
}

/** Delete the folders in `dir` that `named` accepts and that haven't changed for `maxAge`. Real folders only: never a file, never a link. */
async function sweepFolders(dir: string, named: (name: string) => boolean, now: number, maxAge: number): Promise<string[]> {
  const names = await fs.readdir(dir).catch(() => [] as string[]);
  const gone: string[] = [];
  for (const name of names.filter(named)) {
    const stat = await fs.lstat(path.join(dir, name)).catch(() => null);
    if (!stat?.isDirectory() || now - stat.mtimeMs <= maxAge) continue;
    await fs.rm(path.join(dir, name), { recursive: true, force: true });
    gone.push(name);
  }
  return gone;
}

/** Delete imports not opened for `maxAge` (by their folder's time, which `openImport` renews). Only token-named folders are touched. */
export function sweepImports(root = IMPORTS_DIR, now = Date.now(), maxAge = IMPORT_MAX_AGE_MS): Promise<string[]> {
  return sweepFolders(root, isToken, now, maxAge);
}

/** mkdtemp's name for an Image's scratch folder: the prefix and exactly six letters or digits. */
const RENDER_DIR = new RegExp(`^${RENDER_DIR_PREFIX}[0-9A-Za-z]{6}$`);

/** Delete Image scratch folders older than `maxAge` in `tmp`, left when the server died mid-render. Only folders named as render.ts names them are touched. */
export function sweepRenders(tmp = os.tmpdir(), now = Date.now(), maxAge = IMPORT_MAX_AGE_MS): Promise<string[]> {
  return sweepFolders(tmp, (name) => RENDER_DIR.test(name), now, maxAge);
}

/** Both sweeps, two hours after last use. Never throws. */
export async function sweepAll(root = IMPORTS_DIR, tmp = os.tmpdir(), now = Date.now()): Promise<void> {
  await Promise.all([sweepImports(root, now).catch(() => []), sweepRenders(tmp, now).catch(() => [])]);
}

let swept: Promise<void> | null = null;
let every: ReturnType<typeof timers.setInterval> | null = null;
/**
 * The sweep for the first request after the server starts (later calls wait on
 * the same one), and from then on every ten minutes while the server runs. The
 * timer is unref'd: it never keeps the process alive.
 */
export const sweepOnce = (): Promise<void> => {
  every ??= timers.setInterval(() => void sweepAll(), SWEEP_EVERY_MS).unref();
  return (swept ??= sweepAll());
};
