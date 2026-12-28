import { bakeLut, type FootageSpace } from './footage';
import { makeGrade, type Grade, type GradeParams, type PaletteSwatch } from './grade';
import { makeRegionGrades, swatchText } from './region-grade';
import { tableParts, type Table } from './table';

// The grading worker's jobs (W3), as plain functions: grade-worker.ts runs
// them off the main thread, grade-client.ts runs them here when there is no
// worker, and the tests call them directly. A Grade is plain data (objects,
// numbers and Float64Arrays), so it crosses to and from the worker by
// structured clone and still works with partsAt, bakeLut and the sheet's
// `what()` on the other side.

export interface GradeJob {
  palette: PaletteSwatch[];
  params?: Partial<GradeParams>;
  /** Encoded sRGB triplets of a small copy of the photo, as makeGrade takes; none grades the colours alone. */
  sample?: ArrayLike<number> | null;
  /** Lattice points a side for the table's parts (17 while a control is dragged, 33 at rest). */
  size: number;
}

export interface GradeResult {
  grade: Grade;
  /** `tableParts(grade, size)`: tableFromParts makes the table at any strength from them. */
  parts: Float64Array;
  size: number;
}

/** The region grade (W8): the photo's sample and its mattes, one weight 0–1 per sample pixel. */
export interface RegionsJob {
  palette: PaletteSwatch[];
  params?: Partial<GradeParams>;
  /** Encoded sRGB triplets of a small copy of the photo, as makeGrade takes. */
  sample: ArrayLike<number>;
  /** The masks' R (sky) and G (people) at the sample's pixels, 0–1. */
  sky: ArrayLike<number>;
  people: ArrayLike<number>;
  /** The board picture's own sky colours (skyColours); none or empty: it shows none. */
  boardSky?: PaletteSwatch[];
  size: number;
}

export interface RegionsResult {
  /** Each grade and its table's parts at the job's size, as the grade job gives them. */
  rest: GradeResult;
  people: GradeResult;
  /** Null when the photo has too little sky (the sky matte then counts for nothing). */
  sky: GradeResult | null;
  skyShare: number;
  peopleShare: number;
  /** The sky's swatches as the Image's `regions.sky.swatches` takes them ("#rrggbb:share,…"). */
  skySwatches: string;
  /** The sky leans softly (the board shows no sky): `regions.sky.soft`. */
  soft: boolean;
}

export interface LutJob {
  /** Null for the plain conversion. */
  grade: Grade | null;
  strength: number;
  space: FootageSpace;
  size: number;
}

/** The grade for a palette (and photo), and its table's parts. */
export function makeGradeJob({ palette, params, sample, size }: GradeJob): GradeResult {
  const grade = makeGrade(palette, params, sample ?? undefined);
  return { grade, parts: tableParts(grade, size), size };
}

/** The three grades for a photo and its mattes (makeRegionGrades), and their tables' parts. */
export function regionsJob({ palette, params, sample, sky, people, boardSky, size }: RegionsJob): RegionsResult {
  const r = makeRegionGrades(palette, params ?? {}, sample, sky, people, boardSky ?? []);
  const of = (grade: Grade): GradeResult => ({ grade, parts: tableParts(grade, size), size });
  return {
    rest: of(r.rest), people: of(r.people), sky: r.sky && of(r.sky),
    skyShare: r.skyShare, peopleShare: r.peopleShare, skySwatches: swatchText(r.skySwatches), soft: r.soft,
  };
}

/** The LUT for footage, as bakeLut bakes it. */
export function lutJob({ grade, strength, space, size }: LutJob): Table {
  return bakeLut(grade, strength, space, size);
}

// ─── Messages ─────────────────────────────────────────────────────────────

export type WorkRequest =
  | { id: number; kind: 'grade'; job: GradeJob }
  | { id: number; kind: 'regions'; job: RegionsJob }
  | { id: number; kind: 'lut'; job: LutJob };

export type WorkReply =
  | { id: number; ok: true; kind: 'grade'; result: GradeResult }
  | { id: number; ok: true; kind: 'regions'; result: RegionsResult }
  | { id: number; ok: true; kind: 'lut'; result: Table }
  | { id: number; ok: false; error: { name: string; message: string } };

/**
 * One request answered, and what the answer can hand over rather than copy
 * (the parts, the LUT's table). An error comes back as a reply, not a throw.
 */
export function work(req: WorkRequest): { reply: WorkReply; transfer: Transferable[] } {
  try {
    if (req.kind === 'grade') {
      const result = makeGradeJob(req.job);
      return { reply: { id: req.id, ok: true, kind: 'grade', result }, transfer: [result.parts.buffer as ArrayBuffer] };
    }
    if (req.kind === 'regions') {
      const result = regionsJob(req.job);
      const parts = [result.rest, result.people, result.sky].flatMap((r) => (r ? [r.parts.buffer as ArrayBuffer] : []));
      return { reply: { id: req.id, ok: true, kind: 'regions', result }, transfer: parts };
    }
    const result = lutJob(req.job);
    return { reply: { id: req.id, ok: true, kind: 'lut', result }, transfer: [result.data.buffer as ArrayBuffer] };
  } catch (err) {
    const e = err instanceof Error ? err : new Error(String(err));
    return { reply: { id: req.id, ok: false, error: { name: e.name, message: e.message } }, transfer: [] };
  }
}
