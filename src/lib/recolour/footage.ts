import { gradeParts, partsAt, PARTS, srgbDecode, srgbEncode, type Grade } from './grade';
import { fileStem } from '../match/names';
import type { Table } from './table';

// LUTs for DaVinci Resolve (#228): the Recolour grade (grade.ts) baked for the
// footage it will be applied to, as one .cube.
//
// The grade reads and writes encoded sRGB, where the photo's preview lives. A
// LUT's lattice is in the footage's own encoding instead, so each lattice
// point is first turned into the sRGB colour it shows as, graded, and turned
// into Resolve's timeline encoding, Rec.709 primaries with gamma 2.4:
//   - Rec.709 (footage already converted: after Resolve's Color Space
//     Transform, S-Cinetone, Standard): decode gamma 2.4, encode sRGB. At
//     strength 0 the LUT changes nothing.
//   - S-Log3: Sony's curve to scene light, S-Gamut3.Cine or S-Gamut3 to
//     Rec.709 primaries, a soft shoulder above KNEE so what lies past display
//     white rolls off where a plain transform clips, then sRGB. Scene light is
//     shown as display light (no OOTF), as Resolve's Color Space Transform with
//     tone mapping None does: below KNEE the two agree exactly.
//
// The S-Log3 LUT reads Sony's own code values, code / 1023, as the formula is
// written (Sony's technical summary; colour-science's default). That is what
// Resolve hands a LUT for a camera file, which Sony flags as full range so
// Resolve reads it at data levels (a 10-bit black, 95, comes in as 0.093).
// `npm run lut:check` compares against Resolve's own transform, both ways.

export type Footage = 'slog3' | 'rec709';
export type Gamut = 'cine' | 'sgamut3';
export interface FootageSpace {
  footage: Footage;
  /** S-Log3's gamut; ignored for Rec.709. */
  gamut: Gamut;
}

/** Luca's: an A7C II's PP8, S-Gamut3.Cine / S-Log3 (both of his clips say so). */
export const DEFAULT_SPACE: FootageSpace = { footage: 'slog3', gamut: 'cine' };
export const LUT_SIZES = [33, 65] as const;
export type LutSize = (typeof LUT_SIZES)[number];
/**
 * 65 by default: at 33 a log lattice is coarse for the matrix and the
 * shoulder, and the LUT strays from the preview by about 1 ΔE (p95, on Luca's
 * own clips); 65 keeps it to 0.3.
 */
export const DEFAULT_LUT_SIZE: LutSize = 65;

// ─── S-Log3 (Sony, "Technical Summary for S-Gamut3.Cine/S-Log3 and S-Gamut3/S-Log3") ──

const CUT_CODE = 171.2102946929;

/** Normalised code value (10-bit code / 1023) to scene linear reflection (0.18 is grey). */
export function slog3ToLinear(x: number): number {
  const cv = x * 1023;
  return cv >= CUT_CODE ? 10 ** ((cv - 420) / 261.5) * 0.19 - 0.01 : ((cv - 95) * 0.01125) / (CUT_CODE - 95);
}

/** Scene linear reflection to the normalised code value. */
export function linearToSlog3(v: number): number {
  const cv = v >= 0.01125 ? 420 + Math.log10((v + 0.01) / 0.19) * 261.5 : (v * (CUT_CODE - 95)) / 0.01125 + 95;
  return cv / 1023;
}

// ─── Primaries ──────────────────────────────────────────────────────────────

type M3 = readonly [number, number, number, number, number, number, number, number, number];
type Xy = readonly [number, number];

const D65: Xy = [0.3127, 0.329];
const PRIMARIES: Record<Gamut | 'rec709', readonly [Xy, Xy, Xy]> = {
  rec709: [[0.64, 0.33], [0.3, 0.6], [0.15, 0.06]],
  // Sony's published chromaticities, white D65.
  cine: [[0.766, 0.275], [0.225, 0.8], [0.089, -0.087]],
  sgamut3: [[0.73, 0.28], [0.14, 0.855], [0.1, -0.05]],
};

function invert(m: M3): M3 {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g;
  const det = a * A + b * B + c * C;
  return [
    A / det, (c * h - b * i) / det, (b * f - c * e) / det,
    B / det, (a * i - c * g) / det, (c * d - a * f) / det,
    C / det, (b * g - a * h) / det, (a * e - b * d) / det,
  ];
}

function times(x: M3, y: M3): M3 {
  const out: number[] = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) out.push(x[r * 3] * y[c] + x[r * 3 + 1] * y[3 + c] + x[r * 3 + 2] * y[6 + c]);
  return out as unknown as M3;
}

/** RGB to XYZ for primaries and a white, so that white is (1, 1, 1). */
function toXyz([r, g, b]: readonly [Xy, Xy, Xy], [wx, wy]: Xy): M3 {
  const col = ([x, y]: Xy) => [x / y, 1, (1 - x - y) / y];
  const R = col(r), G = col(g), B = col(b);
  const P: M3 = [R[0], G[0], B[0], R[1], G[1], B[1], R[2], G[2], B[2]];
  const W = [wx / wy, 1, (1 - wx - wy) / wy];
  const Pi = invert(P);
  const s = [0, 1, 2].map((k) => Pi[k * 3] * W[0] + Pi[k * 3 + 1] * W[1] + Pi[k * 3 + 2] * W[2]);
  return [P[0] * s[0], P[1] * s[1], P[2] * s[2], P[3] * s[0], P[4] * s[1], P[5] * s[2], P[6] * s[0], P[7] * s[1], P[8] * s[2]];
}

/** Linear S-Gamut3.Cine or S-Gamut3 to linear Rec.709, row by row. Same white, so no adaptation. */
export const TO_REC709: Record<Gamut, M3> = {
  cine: times(invert(toXyz(PRIMARIES.rec709, D65)), toXyz(PRIMARIES.cine, D65)),
  sgamut3: times(invert(toXyz(PRIMARIES.rec709, D65)), toXyz(PRIMARIES.sgamut3, D65)),
};

// ─── Highlights, and Resolve's timeline encoding ────────────────────────────

/** Display light up to here is left as it is; above it rolls off toward white. */
export const KNEE = 0.8;

/**
 * A shoulder from KNEE toward 1 (never quite reached), with the slope of the
 * straight line where it starts, so nothing bands. 1.0 comes out at 0.9; an
 * S-Log3 clip's brightest, about 38, at 0.995.
 */
export function rollOff(v: number): number {
  if (v <= KNEE) return v;
  const t = (v - KNEE) / (1 - KNEE);
  return KNEE + ((1 - KNEE) * t) / (1 + t);
}

export const gamma24Decode = (c: number) => Math.min(1, Math.max(0, c)) ** 2.4;
export const gamma24Encode = (v: number) => Math.min(1, Math.max(0, v)) ** (1 / 2.4);

/**
 * One colour of footage, as the LUT receives it (0–1), to the encoded sRGB it
 * shows as (strength 0): what the grade reads, and the preview of a clip.
 */
export function footageToSrgb(space: FootageSpace, r: number, g: number, b: number, out: Float64Array): Float64Array {
  if (space.footage === 'rec709') {
    out[0] = srgbEncode(gamma24Decode(r));
    out[1] = srgbEncode(gamma24Decode(g));
    out[2] = srgbEncode(gamma24Decode(b));
    return out;
  }
  const m = TO_REC709[space.gamut];
  const lr = slog3ToLinear(r), lg = slog3ToLinear(g), lb = slog3ToLinear(b);
  for (let c = 0; c < 3; c++) {
    const v = m[c * 3] * lr + m[c * 3 + 1] * lg + m[c * 3 + 2] * lb;
    out[c] = srgbEncode(rollOff(Math.max(0, v)));
  }
  return out;
}

/** Encoded sRGB to Resolve's timeline: Rec.709 primaries (sRGB's own), gamma 2.4. */
export function srgbToTimeline(r: number, g: number, b: number, out: Float64Array): Float64Array {
  out[0] = gamma24Encode(srgbDecode(Math.min(1, Math.max(0, r))));
  out[1] = gamma24Encode(srgbDecode(Math.min(1, Math.max(0, g))));
  out[2] = gamma24Encode(srgbDecode(Math.min(1, Math.max(0, b))));
  return out;
}

/**
 * The LUT: footage in, Rec.709 gamma 2.4 out, the grade at `strength` (0–1)
 * between. With no grade, or strength 0, the plain conversion. Red fastest,
 * as table.ts and the .cube file.
 */
export function bakeLut(grade: Grade | null, strength: number, space: FootageSpace, size: number): Table {
  const n = size - 1;
  const data = new Float32Array(size * size * size * 3);
  const shown = new Float64Array(3);
  const graded = new Float64Array(3);
  const parts = new Float64Array(PARTS);
  const out = new Float64Array(3);
  const grading = grade !== null && strength > 0;
  let i = 0;
  for (let b = 0; b < size; b++) {
    for (let g = 0; g < size; g++) {
      for (let r = 0; r < size; r++) {
        footageToSrgb(space, r / n, g / n, b / n, shown);
        if (grading) {
          gradeParts(grade, shown[0], shown[1], shown[2], parts, 0);
          partsAt(parts, 0, strength, graded);
          srgbToTimeline(graded[0], graded[1], graded[2], out);
        } else {
          srgbToTimeline(shown[0], shown[1], shown[2], out);
        }
        data[i++] = out[0];
        data[i++] = out[1];
        data[i++] = out[2];
      }
    }
  }
  return { size, data };
}

// ─── A clip's frame, for the preview ───────────────────────────────────────

/** 16-bit full-range R′G′B′ code (0–65535) to footage 0–1, then shown: every code once. */
const shownBy = new Map<string, Float32Array>();
function curveFor(space: FootageSpace): Float32Array {
  const k = space.footage === 'rec709' ? 'rec709' : `slog3-${space.gamut}`;
  let t = shownBy.get(k);
  if (t) return t;
  t = new Float32Array(65536);
  for (let c = 0; c < 65536; c++) t[c] = space.footage === 'rec709' ? gamma24Decode(c / 65535) : slog3ToLinear(c / 65535);
  shownBy.set(k, t);
  return t;
}

/**
 * A frame as ffmpeg gives it (`rgb48le`, full range: R′G′B′ code / 65535),
 * to 8-bit encoded sRGB, as footageToSrgb shows each pixel.
 */
export function frameToSrgb8(space: FootageSpace, rgb48: Uint16Array): Uint8Array {
  const curve = curveFor(space);
  const out = new Uint8Array(rgb48.length);
  const slog = space.footage === 'slog3';
  const m = TO_REC709[space.gamut];
  for (let i = 0; i < rgb48.length; i += 3) {
    const lr = curve[rgb48[i]], lg = curve[rgb48[i + 1]], lb = curve[rgb48[i + 2]];
    for (let c = 0; c < 3; c++) {
      const v = slog ? rollOff(Math.max(0, m[c * 3] * lr + m[c * 3 + 1] * lg + m[c * 3 + 2] * lb)) : c === 0 ? lr : c === 1 ? lg : lb;
      out[i + c] = Math.round(srgbEncode(Math.min(1, v)) * 255);
    }
  }
  return out;
}

// ─── Names ─────────────────────────────────────────────────────────────────

/** "S-Log3 Cine", "S-Log3 S-Gamut3" or "Rec709": in the file's name and its TITLE. */
export function spaceLabel(space: FootageSpace): string {
  if (space.footage === 'rec709') return 'Rec709';
  return space.gamut === 'cine' ? 'S-Log3 Cine' : 'S-Log3 S-Gamut3';
}

/**
 * `<photo> recoloured · S-Log3 Cine · 33`, the .cube's TITLE and its file name
 * before `.cube`: the photo named as Save names it (no content hash), and
 * nothing that would break the TITLE's one line or a file name.
 */
export function lutName(photo: string, space: FootageSpace, size: number): string {
  const own = fileStem(photo);
  // A name that is only a hash (a board picture's derivative) says nothing.
  const stem = (/^[0-9a-f]{12,}$/i.test(own) ? '' : own).replace(/[\\/:"*?<>|]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Photo';
  return `${stem} recoloured · ${spaceLabel(space)} · ${size}`;
}

/**
 * What a clip says it is, from Sony's XML (`CaptureGammaEquation`,
 * `CaptureColorPrimaries`): S-Log3 with its gamut, else null (Rec.709, or
 * not a Sony clip).
 */
export function spaceFromSony(gamma: string | null, primaries: string | null): FootageSpace | null {
  if (!gamma || !/^s-log3/i.test(gamma)) return null;
  const p = (primaries ?? '').toLowerCase();
  return { footage: 'slog3', gamut: p === 's-gamut3' ? 'sgamut3' : 'cine' };
}
