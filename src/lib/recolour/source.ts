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
  /** The sheet's own group centres (Grade.centres), two numbers per swatch; absent: worked out here. */
  centres?: number[];
  /** The Light switch off: the photo keeps its own lightness (GradeParams.ownLight 1). */
  ownLight?: boolean;
  /** The Preset route's file: Lightroom's sliders fitted (absent: sliders) or the grade's own table in a profile. */
  kind?: 'sliders' | 'profile';
  /** The Preset route: the fit's word only, no file. */
  dry?: boolean;
  /** The Image with masks (W8): the three region grades' own numbers, blended by the photo's masks. */
  regions?: RegionsRequest;
}

/** A grade's numbers as the preview made them (Grade.bias, .light, .centres), so the Mac's grade is the preview's. */
export interface Numbers {
  bias: number[];
  light: number[];
  centres: number[];
}

/**
 * The region grades (region-grade.ts): the rest and the people from the
 * request's swatches, the sky from its own (`swatches` as the bar writes them;
 * `soft` when the board shows no sky), null when the photo has too little sky.
 */
export interface RegionsRequest {
  rest: Numbers;
  people: Numbers;
  sky: (Numbers & { swatches: string; soft: boolean }) | null;
}

/** The grade's params a request asks for: only the Light switch, for now. */
export const paramsOf = (req: { ownLight?: boolean }): { ownLight?: number } => (req.ownLight ? { ownLight: 1 } : {});

/** A preview grade's bias: one finite number per swatch. */
const isBias = (v: unknown, n: number): v is number[] =>
  Array.isArray(v) && v.length === n && v.every((x) => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) < 1e4);
/** A preview grade's light map: LIGHT_POINTS numbers in order, from 0 to exactly 1. */
const isLight = (v: unknown): v is number[] =>
  Array.isArray(v) && v.length === LIGHT_POINTS && v[0] === 0 && v[LIGHT_POINTS - 1] === 1
  && v.every((x, i, a) => typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= 1 && (i === 0 || x >= (a[i - 1] as number)));
/** A preview grade's group centres: none, or two finite numbers per swatch each under 1 in size. */
const isCentres = (v: unknown, n: number): v is number[] =>
  Array.isArray(v) && (v.length === n * 2 || v.length === 0) && v.every((x) => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) < 1);

const numbersOf = (v: unknown, n: number): Numbers | null => {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return isBias(o.bias, n) && isLight(o.light) && isCentres(o.centres, n) ? { bias: o.bias, light: o.light, centres: o.centres } : null;
};

/** `regions`: every grade's numbers whole, for its own colours; an error for anything else. */
function readRegions(v: unknown, n: number): RegionsRequest | { error: string } {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return { error: 'Regions must be rest, people and sky' };
  const r = v as Record<string, unknown>;
  const rest = numbersOf(r.rest, n);
  if (!rest) return { error: 'The rest’s numbers don’t fit' };
  const people = numbersOf(r.people, n);
  if (!people) return { error: 'The people’s numbers don’t fit' };
  if (r.sky === null) return { rest, people, sky: null };
  if (!r.sky || typeof r.sky !== 'object') return { error: 'Regions must be rest, people and sky' };
  const sky = r.sky as Record<string, unknown>;
  const own = typeof sky.swatches === 'string' ? parseSwatches(sky.swatches).length : 0;
  if (!own) return { error: 'No sky colours' };
  if (typeof sky.soft !== 'boolean') return { error: 'Sky’s soft must be true or false' };
  const numbers = numbersOf(sky, own);
  if (!numbers) return { error: 'The sky’s numbers don’t fit' };
  return { rest, people, sky: { ...numbers, swatches: sky.swatches as string, soft: sky.soft } };
}

/**
 * The Image and Preset body, `{ id | token, swatches, strength, bias?, light?, centres?, ownLight?, kind?, dry?, regions? }`:
 * `swatches` is the bar's own string ("#rrggbb:share,…"), `strength` a number,
 * clamped to 0–1, `bias` the preview grade's numbers, one per swatch (left out
 * unless every one is a finite number), `light` its light map (left out unless
 * it is LIGHT_POINTS numbers in order, from 0 to exactly 1), `centres` its group
 * centres (none, or two finite numbers per swatch each under 1 in size; else left out),
 * `ownLight` true for the Light switch off (anything else: the board's light),
 * `kind` "sliders" or "profile" (the Preset's file; absent: sliders), `dry`
 * true or false (the Preset's word alone) and `regions` the Image's region
 * grades (RegionsRequest, every number as the top-level ones but none left
 * out; null: none). An error (400) for anything else.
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
  const bias = isBias(b.bias, swatches.length) ? b.bias : undefined;
  const light = isLight(b.light) ? b.light : undefined;
  const centres = isCentres(b.centres, swatches.length) ? b.centres : undefined;
  if (b.kind !== undefined && b.kind !== 'sliders' && b.kind !== 'profile') return { error: 'Kind must be sliders or profile' };
  if (b.dry !== undefined && typeof b.dry !== 'boolean') return { error: 'Dry must be true or false' };
  const regions = b.regions !== undefined && b.regions !== null ? readRegions(b.regions, swatches.length) : undefined;
  if (regions && 'error' in regions) return regions;
  return {
    ref, swatches, strength: Math.min(1, Math.max(0, raw)),
    ...(bias ? { bias } : {}), ...(light ? { light } : {}), ...(centres ? { centres } : {}),
    ...(b.ownLight === true ? { ownLight: true } : {}),
    ...(b.kind !== undefined ? { kind: b.kind } : {}), ...(b.dry === true ? { dry: true } : {}),
    ...(regions ? { regions } : {}),
  };
}

export const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export const fail = (error: string, status: number): Response => json({ ok: false, error }, status);

/** A Content-Disposition for a download, RFC 5987 (as api/save.ts, with ' ( ) * escaped too). */
export const attachment = (name: string): string =>
  `attachment; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`;
