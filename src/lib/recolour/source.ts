import fs from 'node:fs/promises';
import path from 'node:path';
import { readStore } from '../manifest';
import { PHOTOS_DIR } from '../paths';
import { savedName } from '../save-photo';
import { LIGHT_POINTS, parseSwatches, type PaletteSwatch } from './grade';
import { isToken, openImport } from './imports';

// What the Recolour routes (#227, src/pages/api/recolour/) share: which photo
// a request means, an archive photo by id or an import by token, and the body
// the Image and Preset routes take.

export type SourceRef = { id: string } | { token: string };

export interface Source {
  /** The photo at full size. */
  file: string;
  /** What the files made from it are called: "<name> recoloured.jpg". */
  name: string;
  /** Exif standing in for the file's own (an imported HEIC's or TIFF's); undefined: the file's. */
  exif?: Buffer | null;
  /** An import's preview, made when it came in. */
  preview?: string;
}

/** The photo a request means, or null when there's no such photo (or its file is gone). */
export async function findSource(ref: SourceRef): Promise<Source | null> {
  if ('token' in ref) {
    const imp = await openImport(ref.token);
    return imp && { file: imp.photo, name: imp.name, exif: imp.exif, preview: imp.preview };
  }
  const photo = (await readStore()).find((p) => p.id === ref.id);
  if (!photo) return null;
  const file = path.join(PHOTOS_DIR, photo.filename);
  if (!(await fs.access(file).then(() => true, () => false))) return null;
  // "DSC01234": the name it was given, without the id the archive adds (as Save names it).
  return { file, name: savedName(photo).replace(/\.jpg$/, '') };
}

export interface RecolourRequest {
  ref: SourceRef;
  swatches: PaletteSwatch[];
  /** 0–1. */
  strength: number;
  /** The sheet's own sharing-out of the photo (Grade.bias), so the file matches its preview; absent: worked out here. */
  bias?: number[];
  /** The sheet's own light map (Grade.light), LIGHT_POINTS numbers 0–1 in order; absent: worked out here. */
  light?: number[];
}

/**
 * The Image and Preset body, `{ id | token, swatches, strength, bias?, light? }`:
 * `swatches` is the bar's own string ("#rrggbb:share,…"), `strength` a number,
 * clamped to 0–1, `bias` the preview grade's numbers, one per swatch (left out
 * unless every one is a finite number), `light` its light map (left out unless
 * it is LIGHT_POINTS numbers in order, from 0 to exactly 1). An error (400) for anything else.
 */
export function readRequest(body: unknown): RecolourRequest | { error: string } {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  let ref: SourceRef;
  if (b.token !== undefined) {
    if (!isToken(b.token)) return { error: 'Not an import' };
    ref = { token: b.token };
  } else if (typeof b.id === 'string' && b.id && b.id.length <= 200) {
    ref = { id: b.id };
  } else {
    return { error: 'Expected a photo id or token' };
  }
  const swatches = typeof b.swatches === 'string' ? parseSwatches(b.swatches) : [];
  if (!swatches.length) return { error: 'No colours to use' };
  const raw = typeof b.strength === 'string' && b.strength.trim() ? Number(b.strength) : b.strength;
  if (typeof raw !== 'number' || Number.isNaN(raw)) return { error: 'Strength must be a number' };
  const bias = Array.isArray(b.bias) && b.bias.length === swatches.length && b.bias.every((v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e4)
    ? (b.bias as number[])
    : undefined;
  const light = Array.isArray(b.light) && b.light.length === LIGHT_POINTS && b.light[0] === 0 && b.light[LIGHT_POINTS - 1] === 1
    && b.light.every((v, i, a) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1 && (i === 0 || v >= (a[i - 1] as number)))
    ? (b.light as number[])
    : undefined;
  return { ref, swatches, strength: Math.min(1, Math.max(0, raw)), ...(bias ? { bias } : {}), ...(light ? { light } : {}) };
}

export const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export const fail = (error: string, status: number): Response => json({ ok: false, error }, status);

/** A Content-Disposition for a download, RFC 5987 (as api/save.ts, with ' ( ) * escaped too). */
export const attachment = (name: string): string =>
  `attachment; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`;
