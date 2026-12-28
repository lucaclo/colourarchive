import { gradeParts, partsAt, PARTS, type Grade } from './grade';

// One table, read in three places. The grade (grade.ts) is baked at a given
// strength over encoded sRGB, red fastest (the .cube order), and read back by
// tetrahedral interpolation: here in JS, in the preview shader (preview-gl.ts,
// the same arithmetic in GLSL) and by ffmpeg's lut3d=interp=tetrahedral for
// the full-size Image. All three should agree to well under ΔE 0.5.

export const TABLE_SIZE = 33;

export interface Table {
  size: number;
  /** size³ × RGB, encoded sRGB 0–1, red fastest then green then blue. */
  data: Float32Array;
}

export function bakeTable(g: Grade, strength: number, size = TABLE_SIZE): Table {
  if (!(strength > 0)) return identityTable(size);
  return tableFromParts(tableParts(g, size), size, strength);
}

/**
 * The table at `strength` from a grade's parts (`tableParts`, or the grading
 * worker's, grade-client.ts): only a blend, so it stays on the main thread.
 */
export function tableFromParts(parts: Float64Array, size: number, strength: number): Table {
  if (!(strength > 0)) return identityTable(size);
  // A mismatch would write past the table's end, which a typed array ignores.
  if (parts.length !== size * size * size * PARTS) throw new RangeError(`Parts for ${size} points expected, got ${parts.length / PARTS}`);
  const data = new Float32Array(size * size * size * 3);
  const out = new Float64Array(3);
  for (let i = 0, k = 0; k < parts.length; k += PARTS) {
    partsAt(parts, k, strength, out);
    data[i++] = out[0];
    data[i++] = out[1];
    data[i++] = out[2];
  }
  return { size, data };
}

/**
 * The grade's work at every lattice point, made once a grade (and size): a
 * new strength is then only a blend, well inside a frame of Strength's
 * slider even on a phone. Let go with the grade. Shared: read it, don't
 * change it.
 */
const kept = new WeakMap<Grade, Map<number, Float64Array>>();
export function tableParts(g: Grade, size = TABLE_SIZE): Float64Array {
  let bySize = kept.get(g);
  if (!bySize) kept.set(g, (bySize = new Map()));
  let parts = bySize.get(size);
  if (parts) return parts;
  parts = new Float64Array(size * size * size * PARTS);
  const n = size - 1;
  let k = 0;
  for (let b = 0; b < size; b++) {
    for (let gr = 0; gr < size; gr++) {
      for (let r = 0; r < size; r++, k += PARTS) gradeParts(g, r / n, gr / n, b / n, parts, k);
    }
  }
  bySize.set(size, parts);
  return parts;
}

/** The table that changes nothing. */
export function identityTable(size = TABLE_SIZE): Table {
  const data = new Float32Array(size * size * size * 3);
  const n = size - 1;
  let i = 0;
  for (let b = 0; b < size; b++) for (let g = 0; g < size; g++) for (let r = 0; r < size; r++) {
    data[i++] = r / n;
    data[i++] = g / n;
    data[i++] = b / n;
  }
  return { size, data };
}

/**
 * Encoded sRGB (0–1) through the table, tetrahedral, as ffmpeg's lut3d reads
 * it. Writes into `out`.
 */
export function lookup(t: Table, r: number, g: number, b: number, out: Float64Array = new Float64Array(3)): Float64Array {
  const n = t.size - 1;
  const s = t.size;
  const fr = Math.min(n, Math.max(0, r * n));
  const fg = Math.min(n, Math.max(0, g * n));
  const fb = Math.min(n, Math.max(0, b * n));
  const r0 = Math.min(n - 1, Math.floor(fr));
  const g0 = Math.min(n - 1, Math.floor(fg));
  const b0 = Math.min(n - 1, Math.floor(fb));
  const dr = fr - r0, dg = fg - g0, db = fb - b0;
  const at = (ri: number, gi: number, bi: number) => ((bi * s + gi) * s + ri) * 3;
  const c000 = at(r0, g0, b0);
  const c111 = at(r0 + 1, g0 + 1, b0 + 1);
  const d = t.data;
  // The tetrahedron that holds the point, by the order of its fractions.
  let w0: number, w1: number, w2: number, w3: number, c1: number, c2: number;
  if (dr > dg) {
    if (dg > db) { w0 = 1 - dr; w1 = dr - dg; w2 = dg - db; w3 = db; c1 = at(r0 + 1, g0, b0); c2 = at(r0 + 1, g0 + 1, b0); }
    else if (dr > db) { w0 = 1 - dr; w1 = dr - db; w2 = db - dg; w3 = dg; c1 = at(r0 + 1, g0, b0); c2 = at(r0 + 1, g0, b0 + 1); }
    else { w0 = 1 - db; w1 = db - dr; w2 = dr - dg; w3 = dg; c1 = at(r0, g0, b0 + 1); c2 = at(r0 + 1, g0, b0 + 1); }
  } else {
    if (db > dg) { w0 = 1 - db; w1 = db - dg; w2 = dg - dr; w3 = dr; c1 = at(r0, g0, b0 + 1); c2 = at(r0, g0 + 1, b0 + 1); }
    else if (db > dr) { w0 = 1 - dg; w1 = dg - db; w2 = db - dr; w3 = dr; c1 = at(r0, g0 + 1, b0); c2 = at(r0, g0 + 1, b0 + 1); }
    else { w0 = 1 - dg; w1 = dg - dr; w2 = dr - db; w3 = db; c1 = at(r0, g0 + 1, b0); c2 = at(r0 + 1, g0 + 1, b0); }
  }
  for (let c = 0; c < 3; c++) out[c] = w0 * d[c000 + c] + w1 * d[c1 + c] + w2 * d[c2 + c] + w3 * d[c111 + c];
  return out;
}

/** The table as Adobe Cube 1.0 text, which ffmpeg's lut3d (and Resolve) read. */
export function toCube(t: Table, title = 'Colour Archive'): string {
  const lines = [`TITLE "${title.replace(/"/g, '')}"`, `LUT_3D_SIZE ${t.size}`, 'DOMAIN_MIN 0 0 0', 'DOMAIN_MAX 1 1 1'];
  const d = t.data;
  for (let i = 0; i < d.length; i += 3) lines.push(`${d[i].toFixed(6)} ${d[i + 1].toFixed(6)} ${d[i + 2].toFixed(6)}`);
  return lines.join('\n') + '\n';
}

/** Parse a .cube back (3D only), for the tests and anything that reads one. */
export function fromCube(text: string): Table {
  let size = 0;
  const values: number[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = line.match(/^LUT_3D_SIZE\s+(\d+)/);
    if (m) { size = Number(m[1]); continue; }
    if (/^[A-Z_]/.test(line)) continue;
    const parts = line.split(/\s+/).map(Number);
    if (parts.length === 3 && parts.every(Number.isFinite)) values.push(...parts);
  }
  if (!size || values.length !== size ** 3 * 3) throw new Error('Not a 3D .cube');
  return { size, data: Float32Array.from(values) };
}
