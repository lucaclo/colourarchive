/**
 * Proof (#170): how a page will look printed on Blurb's paper, and which
 * pages will look different there.
 *
 * sRGB goes to Blurb's CMYK through libvips (sharp uses the profile's
 * perceptual table; it offers no other intent), the way a press RIP would
 * separate it. The way back is the profile's colorimetric table (A2B1),
 * evaluated here: the Lab the ink would actually make, relative to the
 * paper's white, so the paper's real black shows and shadows darker than it
 * merge. Both legs are baked once per profile into a 33-point sRGB lookup
 * table; a page is then one trilinear lookup per pixel.
 *
 * A page is marked when, over more than `shiftShare` of its area, colour
 * moves past `shiftDE` (CIEDE2000), or when more than `shadowShare` of it is
 * detail darker than the paper's black, which the paper squeezes into its
 * darkest tones (a flat black has no detail to lose). ΔE stays in the console
 * and the tests; the page says only "Blues shift on paper" or "Shadows close
 * up on paper".
 */
import sharp from 'sharp';

/** Bump when the proof's maths changes, so cached proofs are made again. */
export const PROOF_VERSION = 2;

export const PROOF = {
  /** A pixel has moved past this CIEDE2000. */
  shiftDE: 8,
  /** A page is marked when more than this share of it has moved. */
  shiftShare: 0.15,
  /** Shadows: more than this share of the page darker than the paper's black… */
  shadowShare: 0.25,
  /** …with at least this L* spread among those pixels (a flat black has none). */
  shadowMinSpread: 1,
};

const GRID = 33;

// --- ICC lut16Type (mft2) --------------------------------------------------

export interface Lut16 {
  inCh: number;
  outCh: number;
  grid: number;
  inTables: Float64Array[];
  clut: Float64Array;
  outTables: Float64Array[];
}

/** A tag's bytes from an ICC profile, or null. */
export function readTag(profile: Uint8Array, sig: string): Uint8Array | null {
  const v = new DataView(profile.buffer, profile.byteOffset, profile.byteLength);
  const n = v.getUint32(128);
  for (let i = 0; i < n; i++) {
    const at = 132 + i * 12;
    if (String.fromCharCode(...profile.subarray(at, at + 4)) !== sig) continue;
    return profile.subarray(v.getUint32(at + 4), v.getUint32(at + 4) + v.getUint32(at + 8));
  }
  return null;
}

export function parseLut16(tag: Uint8Array): Lut16 {
  if (String.fromCharCode(...tag.subarray(0, 4)) !== 'mft2') throw new Error('not a lut16 tag');
  const v = new DataView(tag.buffer, tag.byteOffset, tag.byteLength);
  const inCh = tag[8], outCh = tag[9], grid = tag[10];
  const nIn = v.getUint16(48), nOut = v.getUint16(50);
  let at = 52;
  const read = (count: number) => {
    const out = new Float64Array(count);
    for (let i = 0; i < count; i++, at += 2) out[i] = v.getUint16(at) / 65535;
    return out;
  };
  const inTables = Array.from({ length: inCh }, () => read(nIn));
  const clut = read(grid ** inCh * outCh);
  const outTables = Array.from({ length: outCh }, () => read(nOut));
  return { inCh, outCh, grid, inTables, clut, outTables };
}

/** A 1-D table at x in 0–1, linearly between entries. */
function lookup(t: Float64Array, x: number): number {
  const p = Math.min(Math.max(x, 0), 1) * (t.length - 1);
  const i = Math.min(Math.floor(p), t.length - 2);
  return t[i] + (t[i + 1] - t[i]) * (p - i);
}

/** Evaluate a lut16 at `input` (each 0–1) into `out` (each 0–1). */
export function evalLut16(l: Lut16, input: ArrayLike<number>, out: Float64Array): void {
  const g = l.grid - 1;
  const base = new Array<number>(l.inCh), frac = new Array<number>(l.inCh);
  for (let c = 0; c < l.inCh; c++) {
    const p = lookup(l.inTables[c], input[c]) * g;
    base[c] = Math.min(Math.floor(p), g - 1);
    frac[c] = p - base[c];
  }
  const acc = new Float64Array(l.outCh);
  for (let corner = 0; corner < 1 << l.inCh; corner++) {
    let w = 1, idx = 0;
    for (let c = 0; c < l.inCh; c++) {
      const bit = (corner >> (l.inCh - 1 - c)) & 1;
      w *= bit ? frac[c] : 1 - frac[c];
      idx = idx * l.grid + base[c] + bit;
    }
    if (w === 0) continue;
    for (let o = 0; o < l.outCh; o++) acc[o] += w * l.clut[idx * l.outCh + o];
  }
  for (let o = 0; o < l.outCh; o++) out[o] = lookup(l.outTables[o], acc[o]);
}

/** A version 2 lut16's Lab output (legacy 16-bit encoding) as L*, a*, b*. */
const labFromLut = (o: Float64Array): [number, number, number] => [
  (o[0] * 65535 * 100) / 65280,
  (o[1] * 65535) / 256 - 128,
  (o[2] * 65535) / 256 - 128,
];

// --- sRGB and Lab (D50, the profile connection space) ----------------------

export type Lab = [number, number, number];

const toLinear = new Float64Array(256).map((_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});
const D50 = [0.9642, 1, 0.8249];
const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
const fInv = (t: number) => (t ** 3 > 216 / 24389 ? t ** 3 : (116 * t - 16) / (24389 / 27));

/** sRGB (0–255) to Lab under D50, Bradford-adapted as ICC profiles are. */
export function srgbToLab(r: number, g: number, b: number): Lab {
  const R = toLinear[r], G = toLinear[g], B = toLinear[b];
  const x = f((0.4360747 * R + 0.3850649 * G + 0.1430804 * B) / D50[0]);
  const y = f(0.2225045 * R + 0.7168786 * G + 0.0606169 * B);
  const z = f((0.0139322 * R + 0.0971045 * G + 0.7141733 * B) / D50[2]);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

/** Lab under D50 to sRGB (0–255, clipped). */
export function labToSrgb([L, a, b]: Lab): [number, number, number] {
  const fy = (L + 16) / 116;
  const X = fInv(fy + a / 500) * D50[0], Y = fInv(fy), Z = fInv(fy - b / 200) * D50[2];
  const lin = [
    3.1338561 * X - 1.6168667 * Y - 0.4906146 * Z,
    -0.9787684 * X + 1.9161415 * Y + 0.033454 * Z,
    0.0719453 * X - 0.2289914 * Y + 1.4052427 * Z,
  ];
  return lin.map((c) => {
    const v = Math.min(Math.max(c, 0), 1);
    return Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055));
  }) as [number, number, number];
}

/** CIEDE2000 colour difference. */
export function deltaE2000([L1, a1, b1]: Lab, [L2, a2, b2]: Lab): number {
  const rad = Math.PI / 180;
  const C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2);
  const Cm = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7)));
  const a1p = (1 + G) * a1, a2p = (1 + G) * a2;
  const C1p = Math.hypot(a1p, b1), C2p = Math.hypot(a2p, b2);
  const h = (b: number, a: number) => (b === 0 && a === 0 ? 0 : (Math.atan2(b, a) / rad + 360) % 360);
  const h1p = h(b1, a1p), h2p = h(b2, a2p);
  const dL = L2 - L1, dC = C2p - C1p;
  let dh = 0;
  if (C1p * C2p !== 0) {
    dh = h2p - h1p;
    if (dh > 180) dh -= 360;
    else if (dh < -180) dh += 360;
  }
  const dH = 2 * Math.sqrt(C1p * C2p) * Math.sin((dh / 2) * rad);
  const Lm = (L1 + L2) / 2, Cmp = (C1p + C2p) / 2;
  let hm = h1p + h2p;
  if (C1p * C2p !== 0) {
    if (Math.abs(h1p - h2p) > 180) hm += h1p + h2p < 360 ? 360 : -360;
    hm /= 2;
  }
  const T = 1 - 0.17 * Math.cos((hm - 30) * rad) + 0.24 * Math.cos(2 * hm * rad) + 0.32 * Math.cos((3 * hm + 6) * rad) - 0.2 * Math.cos((4 * hm - 63) * rad);
  const SL = 1 + (0.015 * (Lm - 50) ** 2) / Math.sqrt(20 + (Lm - 50) ** 2);
  const SC = 1 + 0.045 * Cmp, SH = 1 + 0.015 * Cmp * T;
  const RT = -2 * Math.sqrt(Cmp ** 7 / (Cmp ** 7 + 25 ** 7)) * Math.sin(60 * Math.exp(-(((hm - 275) / 25) ** 2)) * rad);
  return Math.sqrt((dL / SL) ** 2 + (dC / SC) ** 2 + (dH / SH) ** 2 + RT * (dC / SC) * (dH / SH));
}

/** A colour family by Lab hue, for the mark's words. */
export function hueFamily([, a, b]: Lab): string {
  if (Math.hypot(a, b) < 12) return 'Colours';
  const hue = (Math.atan2(b, a) * 180) / Math.PI;
  const h = (hue + 360) % 360;
  if (h < 50 || h >= 345) return 'Reds';
  if (h < 80) return 'Oranges';
  if (h < 110) return 'Yellows';
  if (h < 170) return 'Greens';
  if (h < 230) return 'Cyans';
  if (h < 315) return 'Blues';
  return 'Magentas';
}

// --- The lookup table --------------------------------------------------------

/** For each point of a 33³ sRGB grid: the Lab printed and the sRGB to show it. */
export interface ProofLut {
  lab: Float32Array;
  rgb: Float32Array;
  /** L* of the paper's black, as printed. */
  blackL: number;
}

/**
 * Build the table from the printer profile at `profilePath` (whose bytes are
 * `profile`): sRGB to its CMYK through libvips, then its A2B1 to Lab.
 */
export async function buildProofLut(profilePath: string, profile: Uint8Array): Promise<ProofLut> {
  const a2b1 = readTag(profile, 'A2B1');
  if (!a2b1) throw new Error('the profile has no colorimetric table');
  const lut = parseLut16(a2b1);
  const n = GRID ** 3;
  const grid = Buffer.alloc(n * 3);
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / (GRID * GRID)), g = Math.floor(i / GRID) % GRID, b = i % GRID;
    grid[i * 3] = Math.round((r * 255) / (GRID - 1));
    grid[i * 3 + 1] = Math.round((g * 255) / (GRID - 1));
    grid[i * 3 + 2] = Math.round((b * 255) / (GRID - 1));
  }
  const cmyk = await sharp(grid, { raw: { width: n, height: 1, channels: 3 } }).withIccProfile(profilePath).raw().toBuffer({ resolveWithObject: true });
  if (cmyk.info.channels !== 4) throw new Error(`expected CMYK, got ${cmyk.info.channels} channels`);
  const lab = new Float32Array(n * 3), rgb = new Float32Array(n * 3);
  const out = new Float64Array(3), ink = new Float64Array(4);
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 4; c++) ink[c] = cmyk.data[i * 4 + c] / 255;
    evalLut16(lut, ink, out);
    const L = labFromLut(out);
    const s = labToSrgb(L);
    for (let c = 0; c < 3; c++) { lab[i * 3 + c] = L[c]; rgb[i * 3 + c] = s[c]; }
  }
  return { lab, rgb, blackL: lab[0] };
}

/** Trilinear lookup of `table` (33³ × 3) at an sRGB colour, into `out`. */
function trilinear(table: Float32Array, r: number, g: number, b: number, out: Float64Array): void {
  const s = (GRID - 1) / 255;
  const pr = r * s, pg = g * s, pb = b * s;
  const ir = Math.min(Math.floor(pr), GRID - 2), ig = Math.min(Math.floor(pg), GRID - 2), ib = Math.min(Math.floor(pb), GRID - 2);
  const fr = pr - ir, fg = pg - ig, fb = pb - ib;
  out[0] = out[1] = out[2] = 0;
  for (let k = 0; k < 8; k++) {
    const dr = k >> 2, dg = (k >> 1) & 1, db = k & 1;
    const w = (dr ? fr : 1 - fr) * (dg ? fg : 1 - fg) * (db ? fb : 1 - fb);
    if (w === 0) continue;
    const at = (((ir + dr) * GRID + ig + dg) * GRID + ib + db) * 3;
    out[0] += w * table[at];
    out[1] += w * table[at + 1];
    out[2] += w * table[at + 2];
  }
}

export interface ProofMark {
  kind: 'shift' | 'shadows';
  reason: string;
}

export interface ProofResult {
  /** The page as it will print, sRGB, same size and channels as given. */
  rgb: Buffer;
  marks: ProofMark[];
  /** For the console and the tests. */
  stats: { moved: number; family: string; shadowShare: number; spreadScreen: number; spreadPaper: number };
}

const spread = (sum: number, sq: number, n: number) => (n ? Math.sqrt(Math.max(0, sq / n - (sum / n) ** 2)) : 0);

/** A rectangle of the page, in pixels. */
export interface Rect { x: number; y: number; w: number; h: number }

/**
 * Proof one page's pixels (sRGB, `channels` 3 or 4, alpha ignored). With
 * `area`, the marks are judged over those rectangles only (the photographs,
 * not the paper around them); the image is the whole page either way.
 */
export function proofPixels(pixels: Uint8Array, channels: number, lut: ProofLut, area?: { width: number; rects: Rect[] }): ProofResult {
  const count = Math.floor(pixels.length / channels);
  const rgb = Buffer.alloc(count * 3);
  let judged: Uint8Array | null = null;
  if (area) {
    judged = new Uint8Array(count);
    const height = Math.floor(count / area.width);
    for (const r of area.rects) {
      const x0 = Math.max(0, Math.round(r.x)), x1 = Math.min(area.width, Math.round(r.x + r.w));
      const y0 = Math.max(0, Math.round(r.y)), y1 = Math.min(height, Math.round(r.y + r.h));
      for (let y = y0; y < y1; y++) judged.fill(1, y * area.width + x0, y * area.width + x1);
    }
  }
  let total = 0;
  const shown = new Float64Array(3), printed = new Float64Array(3);
  let moved = 0;
  const families = new Map<string, number>();
  let dark = 0, sumS = 0, sqS = 0, sumP = 0, sqP = 0;
  const floor = lut.blackL;
  for (let i = 0; i < count; i++) {
    const r = pixels[i * channels], g = pixels[i * channels + 1], b = pixels[i * channels + 2];
    trilinear(lut.rgb, r, g, b, shown);
    rgb[i * 3] = Math.round(shown[0]);
    rgb[i * 3 + 1] = Math.round(shown[1]);
    rgb[i * 3 + 2] = Math.round(shown[2]);
    if (judged && !judged[i]) continue;
    total++;
    trilinear(lut.lab, r, g, b, printed);
    const before = srgbToLab(r, g, b);
    const after: Lab = [printed[0], printed[1], printed[2]];
    if (deltaE2000(before, after) > PROOF.shiftDE) {
      moved++;
      const fam = hueFamily(before);
      families.set(fam, (families.get(fam) ?? 0) + 1);
    }
    if (before[0] < floor) {
      dark++;
      sumS += before[0]; sqS += before[0] ** 2;
      sumP += after[0]; sqP += after[0] ** 2;
    }
  }
  const marks: ProofMark[] = [];
  const movedShare = total ? moved / total : 0;
  const family = [...families].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
  if (movedShare > PROOF.shiftShare) marks.push({ kind: 'shift', reason: `${family} shift on paper` });
  const shadowShare = total ? dark / total : 0;
  const spreadScreen = spread(sumS, sqS, dark), spreadPaper = spread(sumP, sqP, dark);
  if (shadowShare > PROOF.shadowShare && spreadScreen >= PROOF.shadowMinSpread) {
    marks.push({ kind: 'shadows', reason: 'Shadows close up on paper' });
  }
  return { rgb, marks, stats: { moved: movedShare, family, shadowShare, spreadScreen, spreadPaper } };
}
