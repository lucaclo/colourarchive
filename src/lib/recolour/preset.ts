import { randomBytes } from 'node:crypto';
import sharp from 'sharp';
import { clampAdjustments, identityAdjustments, type Adjustments, type PointColorSwatch } from '../match/adjustments';
import { atPointStage, POINT_NEUTRAL, prepareLr, proHsv, renderLinear, type LrTables } from '../match/lr-model';
import { lrTables } from '../match/lr-tables-node';
import { HSL_BANDS } from '../match/types';
import { closeness, simulate, type SimTarget } from '../match/simulate';
import { measureSample, type DecodedSample } from '../match/stats-core';
import { CRS_NS, CRS_VERSION, esc, PROCESS_VERSION, toXmp } from '../match/xmp';
import { centresFor, linearToOklab, makeGrade, parseSwatches, srgbDecode, srgbEncode, type Grade, type PaletteSwatch } from './grade';
import { regionParams } from './region-grade';
import { RGB_TABLE_POINTS, rgbTable } from './rgbtable';
import { bakeTable, lookup, type Table } from './table';
import { paramsOf, type RecolourRequest, type RegionsRequest } from './source';

// The Recolour preset (#227): Lightroom's own sliders fitted to the recoloured
// photo. The target is exact and pixel-aligned (the same photo through the
// table), so the fit is per pixel. The preset is solved on the finished photo,
// so in Lightroom it goes on top of the photo's current edit.
//
// How close it gets is Match's own distance (simulate.ts `closeness`), so the
// word is Match's: "Same grade" at 0.75 or under, else "Near it".

export const SAME_GRADE = 0.75;

/** A photo's pixels for the fit: linear sRGB, about `pixels` of them. */
export interface RecolourSample {
  n: number;
  linear: Float32Array;
}

/** Decode a photo (any format sharp reads) to an upright sRGB sample. */
export async function samplePhoto(input: Buffer | string, pixels = 16384): Promise<RecolourSample> {
  const meta = await sharp(input).rotate().metadata();
  const w0 = meta.width ?? 1, h0 = meta.height ?? 1;
  const k = Math.min(1, Math.sqrt(pixels / (w0 * h0)));
  const { data, info } = await sharp(input)
    .rotate()
    .resize(Math.max(1, Math.round(w0 * k)), Math.max(1, Math.round(h0 * k)), { fit: 'fill' })
    .toColourspace('srgb')
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const n = info.width * info.height;
  const linear = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) linear[i] = srgbDecode(data[i] / 255);
  return { n, linear };
}

/**
 * The sheet's own numbers (`bias`, `light` and `centres`: what the photo's
 * sample made in the preview) set on a grade made from the same swatches and
 * params, so the Mac's grade is the preview's. False, the grade untouched,
 * when they don't fit it. Centres sent empty: the preview made none (no sample
 * of the photo), so none here.
 */
export function setSent(g: Grade, n: { bias?: number[]; light?: number[]; centres?: number[] }): boolean {
  if (!(n.bias && n.bias.length === g.bias.length && n.light && n.light.length === g.light.length)) return false;
  if (!(n.centres && (n.centres.length === g.bias.length * 2 || n.centres.length === 0))) return false;
  g.bias.set(n.bias);
  g.light.set(n.light);
  g.centres = Float64Array.from(n.centres);
  return true;
}

/**
 * The grade a request means: the sheet's own (its `bias`, `light` and
 * `centres`, so the file is the preview), else made for this photo from a
 * sample of it.
 */
export async function requestGrade(
  req: { swatches: PaletteSwatch[]; bias?: number[]; light?: number[]; centres?: number[]; ownLight?: boolean },
  file: string,
  sample?: RecolourSample,
): Promise<Grade> {
  const params = paramsOf(req);
  const g = makeGrade(req.swatches, params);
  if (setSent(g, req)) return g;
  const sent = req.bias && req.bias.length === g.bias.length && req.light && req.light.length === g.light.length;
  const s = sample ?? (await samplePhoto(file, 4096));
  const encoded = new Float32Array(s.n * 3);
  for (let i = 0; i < encoded.length; i++) encoded[i] = srgbEncode(s.linear[i]);
  const own = makeGrade(req.swatches, params, encoded);
  // A sheet from before the light map or the group centres: what it sent, the
  // rest from here, the centres grouped by the bias it sent.
  if (req.bias && req.bias.length === own.bias.length) {
    own.bias.set(req.bias);
    own.centres = centresFor(own, encoded);
  }
  if (sent) own.light.set(req.light!);
  return own;
}

/**
 * The Image's region grades (W8) a request means: each made from its swatches
 * with its region's params (`regionParams`), the sheet's own numbers set, so
 * each is the preview's. readRequest has checked that the numbers fit.
 */
export function requestRegions(req: { swatches: PaletteSwatch[]; ownLight?: boolean; regions: RegionsRequest }): { rest: Grade; people: Grade; sky: Grade | null } {
  const params = paramsOf(req);
  const { rest, people, sky } = req.regions;
  const soft = sky?.soft ?? false;
  const made = (swatches: PaletteSwatch[], kind: 'rest' | 'people' | 'sky', n: RegionsRequest['rest']) => {
    const g = makeGrade(swatches, regionParams(kind, params, soft));
    if (!setSent(g, n)) throw new RangeError(`The ${kind}’s numbers don’t fit its colours`);
    return g;
  };
  return {
    rest: made(req.swatches, 'rest', rest),
    people: made(req.swatches, 'people', people),
    sky: sky && made(parseSwatches(sky.swatches), 'sky', sky),
  };
}

/** The sample through the table: the target, linear sRGB. */
export function recolouredSample(s: RecolourSample, table: Table): Float32Array {
  const out = new Float32Array(s.n * 3);
  const px = new Float64Array(3);
  for (let i = 0; i < s.n; i++) {
    lookup(table, srgbEncode(s.linear[i * 3]), srgbEncode(s.linear[i * 3 + 1]), srgbEncode(s.linear[i * 3 + 2]), px);
    for (let c = 0; c < 3; c++) out[i * 3 + c] = srgbDecode(Math.min(1, Math.max(0, px[c])));
  }
  return out;
}

/** The sample as Match's simulator takes it: no masks. */
export function asDecoded(s: RecolourSample): DecodedSample {
  return { n: s.n, linear: s.linear, bits: new Uint16Array(s.n), regions: [], coverage: {} };
}

/** Match's target, measured from pixels. */
export function targetOf(d: DecodedSample, linear: Float32Array): SimTarget {
  const m = measureSample(d, linear);
  const zones: SimTarget['zones'] = {};
  for (const z of ['zone.shadow', 'zone.midtone', 'zone.highlight'] as const) {
    const r = m.regions[z];
    if (r) zones[z] = { L: r.L.mean, a: r.ab.a, b: r.ab.b, C: r.C.mean, coverage: r.coverage };
  }
  return { percentiles: [...(m.regions.global?.percentiles ?? [])], zones, bands: m.hslBands.map((b) => ({ ...b })), regions: {} };
}

export interface PresetFit {
  adj: Adjustments;
  /** Match's distance from the recoloured photo, ΔE units. */
  distance: number;
  word: 'Same grade' | 'Near it';
  /** Mean per-pixel ΔE (OKLab × 100) from the recoloured photo, before and after. */
  before: number;
  after: number;
}

// ─── The fit ──────────────────────────────────────────────────────────────
//
// Levenberg–Marquardt on Lightroom's colour sliders, through Match's model of
// Lightroom (lr-model.ts), against every sampled pixel of the recoloured photo
// in OKLab. Sensitivities by finite differences on a thinned sample; a step is
// kept only if the full sample gets closer. Every slider pays for its distance
// from zero (the prior), so of two near-equal answers the smaller move wins,
// as in Match (refine.ts).

interface Knob {
  get(a: Adjustments): number;
  set(a: Adjustments, v: number): void;
  /** Finite-difference step. */
  delta: number;
  /** A big move, for the prior. */
  scale: number;
}

const clampTo = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const slider = (get: (a: Adjustments) => number, set: (a: Adjustments, v: number) => void, delta = 5): Knob => ({
  get, set: (a, v) => set(a, clampTo(v, -100, 100)), delta, scale: 100,
});

/** A Colour Grading wheel as two cartesian knobs (as refine.ts has it),
 *  plus its Luminance: the light the recolour changes, carried without
 *  Exposure or a curve so the photo's own stay as they are. */
function wheel(name: 'global' | 'shadows' | 'midtones' | 'highlights'): Knob[] {
  const xy = (a: Adjustments) => {
    const w = a.grading[name];
    const r = (w.hue * Math.PI) / 180;
    return [w.sat * Math.cos(r), w.sat * Math.sin(r)];
  };
  const put = (a: Adjustments, x: number, y: number) => {
    const sat = Math.min(100, Math.hypot(x, y));
    let hue = (Math.atan2(y, x) * 180) / Math.PI;
    if (hue < 0) hue += 360;
    const w = a.grading[name];
    a.grading[name] = { ...w, hue: sat > 0.5 ? hue : w.hue, sat };
  };
  return [
    { get: (a) => xy(a)[0], set: (a, v) => put(a, v, xy(a)[1]), delta: 3, scale: 100 },
    { get: (a) => xy(a)[1], set: (a, v) => put(a, xy(a)[0], v), delta: 3, scale: 100 },
    slider((a) => a.grading[name].lum, (a, v) => { a.grading[name] = { ...a.grading[name], lum: v }; }),
  ];
}

function globalKnobs(): Knob[] {
  const knobs: Knob[] = [
    slider((a) => a.vibrance, (a, v) => { a.vibrance = v; }),
    slider((a) => a.saturation, (a, v) => { a.saturation = v; }),
  ];
  for (const b of HSL_BANDS) {
    for (const f of ['hue', 'sat', 'lum'] as const) knobs.push(slider((a) => a.hsl[b.key][f], (a, v) => { a.hsl[b.key][f] = v; }));
  }
  knobs.push(...wheel('shadows'), ...wheel('midtones'), ...wheel('highlights'), ...wheel('global'));
  return knobs;
}

function pointKnobs(i: number): Knob[] {
  return (['hue', 'sat', 'lum'] as const).map((f) => slider((a) => a.pointColors[i][f], (a, v) => { a.pointColors[i][f] = v; }));
}

/** Prior weight: a 100-step move on one slider costs this much mean ΔE². */
const PRIOR = 0.5;
const JACOBIAN_PIXELS = 3000;
const POINT_MAX = 8;

const copyAdj = (a: Adjustments): Adjustments => structuredClone(a);

/** Solve (A + λ·diag(A) + P) x = g by Cholesky; A symmetric positive semi-definite. */
function solveDamped(A: Float64Array, g: Float64Array, n: number, lambda: number, prior: Float64Array): Float64Array {
  const M = new Float64Array(n * n);
  for (let i = 0; i < n * n; i++) M[i] = A[i];
  for (let i = 0; i < n; i++) M[i * n + i] += lambda * Math.max(A[i * n + i], 1e-6) + prior[i];
  const L = new Float64Array(n * n);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) {
      let sum = M[i * n + j];
      for (let k = 0; k < j; k++) sum -= L[i * n + k] * L[j * n + k];
      L[i * n + j] = i === j ? Math.sqrt(Math.max(sum, 1e-12)) : sum / L[j * n + j];
    }
  }
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let sum = g[i];
    for (let k = 0; k < i; k++) sum -= L[i * n + k] * y[k];
    y[i] = sum / L[i * n + i];
  }
  const x = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) {
    let sum = y[i];
    for (let k = i + 1; k < n; k++) sum -= L[k * n + i] * x[k];
    x[i] = sum / L[i * n + i];
  }
  return x;
}

class Fit {
  private target: Float32Array;
  private thin: number[];
  constructor(private sample: RecolourSample, targetLinear: Float32Array, private tables: LrTables) {
    this.target = new Float32Array(sample.n * 3);
    const lab = new Float64Array(3);
    for (let i = 0; i < sample.n; i++) {
      linearToOklab(targetLinear[i * 3], targetLinear[i * 3 + 1], targetLinear[i * 3 + 2], lab);
      this.target[i * 3] = lab[0]; this.target[i * 3 + 1] = lab[1]; this.target[i * 3 + 2] = lab[2];
    }
    const stride = Math.max(1, Math.floor(sample.n / JACOBIAN_PIXELS));
    this.thin = [];
    for (let i = 0; i < sample.n; i += stride) this.thin.push(i);
  }

  /** Residuals (target − render, OKLab × 100) over `pixels`. */
  residuals(adj: Adjustments, pixels: ArrayLike<number> | null): Float64Array {
    const prep = prepareLr(adj, this.tables);
    const s = this.sample;
    const n = pixels ? pixels.length : s.n;
    const r = new Float64Array(n * 3);
    const px = new Float64Array(3);
    const lab = new Float64Array(3);
    for (let j = 0; j < n; j++) {
      const i = pixels ? pixels[j] : j;
      renderLinear(prep, s.linear[i * 3], s.linear[i * 3 + 1], s.linear[i * 3 + 2], null, px);
      linearToOklab(px[0], px[1], px[2], lab);
      for (let c = 0; c < 3; c++) r[j * 3 + c] = 100 * (this.target[i * 3 + c] - lab[c]);
    }
    return r;
  }

  /** Mean squared ΔE over the whole sample, plus the prior. */
  cost(adj: Adjustments, knobs: Knob[]): { cost: number; meanDeltaE: number; r: Float64Array } {
    const r = this.residuals(adj, null);
    let sq = 0;
    let de = 0;
    for (let j = 0; j < r.length; j += 3) {
      const e2 = r[j] * r[j] + r[j + 1] * r[j + 1] + r[j + 2] * r[j + 2];
      sq += e2;
      de += Math.sqrt(e2);
    }
    const n = r.length / 3;
    let prior = 0;
    for (const k of knobs) prior += (k.get(adj) / k.scale) ** 2;
    return { cost: sq / n + PRIOR * prior, meanDeltaE: de / n, r };
  }

  /** A few Levenberg–Marquardt steps on `knobs`. */
  solve(start: Adjustments, knobs: Knob[], iterations: number): Adjustments {
    let adj = copyAdj(start);
    let best = this.cost(adj, knobs);
    let lambda = 1e-2;
    const p = knobs.length;
    const prior = new Float64Array(p).map((_, i) => PRIOR / knobs[i].scale ** 2);
    for (let it = 0; it < iterations; it++) {
      const m = this.thin.length * 3;
      const r0 = this.residuals(adj, this.thin);
      const J = knobs.map((k) => {
        const probe = copyAdj(adj);
        const v = k.get(probe);
        const step = v + k.delta <= 100 ? k.delta : -k.delta;
        k.set(probe, v + step);
        const actual = k.get(probe) - v;
        if (Math.abs(actual) < 1e-9) return new Float64Array(m);
        const r1 = this.residuals(probe, this.thin);
        // d(render)/d(knob) = −d(residual)/d(knob)
        const col = new Float64Array(m);
        for (let i = 0; i < m; i++) col[i] = (r0[i] - r1[i]) / actual;
        return col;
      });
      // Normal equations, mean over pixels, with the prior's gradient.
      const pixels = this.thin.length;
      const A = new Float64Array(p * p);
      const g = new Float64Array(p);
      for (let a = 0; a < p; a++) {
        const ca = J[a];
        let ga = 0;
        for (let i = 0; i < m; i++) ga += ca[i] * r0[i];
        g[a] = ga / pixels - prior[a] * knobs[a].get(adj);
        for (let b = 0; b <= a; b++) {
          const cb = J[b];
          let s = 0;
          for (let i = 0; i < m; i++) s += ca[i] * cb[i];
          A[a * p + b] = A[b * p + a] = s / pixels;
        }
      }
      let improved = false;
      for (let tries = 0; tries < 4 && !improved; tries++) {
        const dx = solveDamped(A, g, p, lambda, prior);
        const next = copyAdj(adj);
        knobs.forEach((k, i) => {
          const step = clampTo(dx[i], -40, 40);
          if (Number.isFinite(step)) k.set(next, k.get(next) + step);
        });
        const c = this.cost(next, knobs);
        if (c.cost < best.cost - 1e-4) {
          adj = next;
          best = c;
          lambda = Math.max(1e-4, lambda / 3);
          improved = true;
        } else {
          lambda *= 4;
        }
      }
      if (!improved) break;
    }
    return adj;
  }

  /**
   * Point Color swatches where the global sliders still miss most: the
   * photo's colours (as Point Color sees them, after the mixer) binned by
   * hue, the bins with the most error left first, up to POINT_MAX.
   */
  swatches(adj: Adjustments): PointColorSwatch[] {
    const prep = prepareLr({ ...adj, pointColors: [] }, this.tables);
    const r = this.residuals(adj, null);
    const BINS = 24;
    const bins = Array.from({ length: BINS }, () => ({ err: 0, n: 0, sum: [0, 0, 0], sats: [] as number[], vals: [] as number[] }));
    const px = new Float64Array(3);
    let total = 0;
    for (let i = 0; i < this.sample.n; i++) {
      const e2 = r[i * 3] ** 2 + r[i * 3 + 1] ** 2 + r[i * 3 + 2] ** 2;
      total += e2;
      atPointStage(prep, this.sample.linear[i * 3], this.sample.linear[i * 3 + 1], this.sample.linear[i * 3 + 2], px);
      const [h, sat, v] = proHsv(Math.max(0, px[0]), Math.max(0, px[1]), Math.max(0, px[2]));
      const ev = srgbEncode(Math.min(1, v));
      // Lightroom won't sample near-neutral or near-black colours.
      if (sat < POINT_NEUTRAL * 1.5 || ev < 0.06) continue;
      const b = bins[Math.floor(((h / (2 * Math.PI)) * BINS + BINS) % BINS)];
      b.err += e2;
      b.n++;
      b.sum[0] += px[0]; b.sum[1] += px[1]; b.sum[2] += px[2];
      b.sats.push(sat);
      b.vals.push(ev);
    }
    const quantile = (xs: number[], q: number) => {
      const s = [...xs].sort((a, b) => a - b);
      return s[Math.min(s.length - 1, Math.max(0, Math.round(q * (s.length - 1))))] ?? 0;
    };
    const span = (xs: number[], c: number): [number, number, number, number] => {
      const lo = Math.min(c, quantile(xs, 0.15));
      const hi = Math.max(c, quantile(xs, 0.85));
      const c01 = (x: number) => Math.min(1, Math.max(0, x));
      return [c01(lo - 0.25), c01(lo), c01(hi), c01(hi + 0.25)];
    };
    return bins
      .map((b, i) => ({ b, i }))
      .filter(({ b }) => b.n >= this.sample.n * 0.01 && b.err >= total * 0.03)
      .sort((x, y) => y.b.err - x.b.err)
      // Neighbouring bins are one colour: keep the worse of two that touch.
      .filter((x, k, all) => !all.slice(0, k).some((y) => Math.min((x.i - y.i + BINS) % BINS, (y.i - x.i + BINS) % BINS) <= 1))
      .slice(0, POINT_MAX)
      .map(({ b }) => {
        const [h, sat, v] = proHsv(...(b.sum.map((x) => Math.max(0, x / b.n)) as [number, number, number]));
        const ev = srgbEncode(Math.min(1, v));
        return {
          region: 'global',
          label: 'Colour',
          source: [Math.min(5.9999, ((h / (2 * Math.PI)) * 6 + 6) % 6), sat, v],
          hue: 0, sat: 0, lum: 0, range: 50,
          hueRange: [0, 1 / 3, 2 / 3, 1],
          satRange: span(b.sats, sat),
          lumRange: span(b.vals, ev),
          rationale: 'Recolour',
        } as PointColorSwatch;
      });
  }
}

/** Fit Lightroom's colour sliders to the photo through `table`. */
export function fitPreset(sample: RecolourSample, table: Table, tables: LrTables): PresetFit {
  const d = asDecoded(sample);
  const targetLinear = recolouredSample(sample, table);
  const target = targetOf(d, targetLinear);
  const fit = new Fit(sample, targetLinear, tables);
  const global = globalKnobs();
  const start = identityAdjustments();
  const before = fit.cost(start, global).meanDeltaE;
  // 1. The global colour sliders.
  let adj = fit.solve(start, global, 6);
  // 2. Point Color where they still miss, then everything together.
  const points = fit.swatches(adj);
  if (points.length) {
    const withPoints = { ...copyAdj(adj), pointColors: points };
    const all = [...global, ...points.flatMap((_, i) => pointKnobs(i))];
    const solved = fit.solve(withPoints, all, 5);
    // A swatch that barely moves anything is noise in the preset.
    solved.pointColors = solved.pointColors.filter((p) => Math.max(Math.abs(p.hue), Math.abs(p.sat), Math.abs(p.lum)) >= 3);
    if (fit.cost(solved, []).meanDeltaE < fit.cost(adj, []).meanDeltaE) adj = solved;
  }
  adj = clampAdjustments(adj);
  const after = fit.cost(adj, []).meanDeltaE;
  const distance = closeness(simulate(adj, d, tables), target).distance;
  return { adj, distance, word: distance <= SAME_GRADE ? 'Same grade' : 'Near it', before, after };
}

/** The preset file: named `<photo name> recoloured`, in the "Colour Archive" group. */
export function presetXmp(adj: Adjustments, photoName: string): string {
  const name = `${photoName} recoloured`;
  return toXmp(adj, { name, group: 'Colour Archive', seed: `recolour:${name}`, includeMasks: false, colourOnly: true });
}

/** A fresh id, as Lightroom writes them: 32 upper-case hex digits. */
const freshId = (): string => randomBytes(16).toString('hex').toUpperCase();

/**
 * The Profile (W2): a Normal preset whose `crs:Look` carries `table` itself
 * (rgbtable.ts), so Lightroom applies the exact colours, not a slider fit.
 * Named and grouped as the Sliders preset, and colours only like it
 * (decisions, 2026-12-21): the Look and nothing else. Its table text keeps
 * `'` as it is (`esc` leaves it): escaped, the table reportedly breaks.
 */
export function profileXmp(table: Table, photoName: string): string {
  // Its own name, as its file's: beside the Sliders preset in Lightroom's list, not a twin of it.
  const name = esc(`${photoName} recoloured profile`);
  const group = esc('Colour Archive');
  const { id, text } = rgbTable(table);
  const alt = (tag: string, value: string, pad: string) => `${pad}<crs:${tag}>
${pad} <rdf:Alt>
${pad}  <rdf:li xml:lang="x-default">${value}</rdf:li>
${pad} </rdf:Alt>
${pad}</crs:${tag}>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/" x:xmptk="Colour Archive">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:crs="${CRS_NS}"
    crs:PresetType="Normal"
    crs:Cluster=""
    crs:UUID="${freshId()}"
    crs:SupportsAmount="True"
    crs:SupportsColor="True"
    crs:SupportsMonochrome="False"
    crs:SupportsHighDynamicRange="True"
    crs:SupportsNormalDynamicRange="True"
    crs:SupportsSceneReferred="True"
    crs:SupportsOutputReferred="True"
    crs:CameraModelRestriction=""
    crs:Copyright=""
    crs:ContactInfo=""
    crs:Version="${CRS_VERSION}"
    crs:ProcessVersion="${PROCESS_VERSION}"
    crs:HasSettings="True"
    crs:ShowInPresets="True">
${alt('Name', name, '   ')}
${alt('ShortName', name, '   ')}
${alt('SortName', name.toLowerCase(), '   ')}
${alt('Group', group, '   ')}
   <crs:Look>
    <rdf:Description
     crs:Name="${name}"
     crs:Amount="1"
     crs:UUID="${freshId()}"
     crs:SupportsAmount="true">
${alt('Group', group, '     ')}
     <crs:Parameters>
      <rdf:Description
       crs:Version="${CRS_VERSION}"
       crs:ProcessVersion="${PROCESS_VERSION}"
       crs:ConvertToGrayscale="False"
       crs:CameraProfile="Adobe Standard"
       crs:RGBTable="${id}"
       crs:Table_${id}="${esc(text)}"/>
     </crs:Parameters>
    </rdf:Description>
   </crs:Look>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
`;
}

/**
 * What the Preset route answers. Sliders (kind absent or "sliders"): the fit,
 * `{ ok, filename, xmp, distance, word }`; dry, its word alone `{ ok, word }`.
 * Profile: the grade baked at the request's strength, 32 points a side,
 * `{ ok, xmp, filename, word: '' }`; dry, `{ ok, word: '' }` (nothing to fit).
 */
export async function presetAnswer(req: RecolourRequest, source: { file: string; name: string }): Promise<Record<string, unknown>> {
  if (req.kind === 'profile') {
    if (req.dry) return { ok: true, word: '' };
    const table = bakeTable(await requestGrade(req, source.file), req.strength, RGB_TABLE_POINTS);
    return { ok: true, xmp: profileXmp(table, source.name), filename: `${source.name} recoloured profile.xmp`, word: '' };
  }
  const sample = await samplePhoto(source.file);
  const fit = fitPreset(sample, bakeTable(await requestGrade(req, source.file, sample), req.strength), await lrTables());
  if (req.dry) return { ok: true, word: fit.word };
  return {
    ok: true,
    filename: `${source.name} recoloured.xmp`,
    xmp: presetXmp(fit.adj, source.name),
    distance: fit.distance,
    word: fit.word,
  };
}
