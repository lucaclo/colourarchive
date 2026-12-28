// Recolour's masks (#231 W8) fitted to the picture: the Swift helper's coarse
// mattes (DETR's classes at 448 × 448, scaled up; masks.ts) and the picture,
// at the same size, become soft mattes that follow its edges. Pure functions
// over typed arrays.
//
// The sky is decided again over the whole picture, by colour, with DETR as the
// prior: DETR makes region-sized mistakes (half a stone wall called sky, the
// dark sky above a roof missed), not only ragged edges.
//   1. Two colour models (OKLab and the height in the frame, a Gaussian mixture
//      of three each), sky and not-sky, from DETR's labels, each pixel weighted
//      by its distance from DETR's own boundary.
//   2. Regions: the picture cut where its colour changes (Felzenszwalb and
//      Huttenlocher's graph segmentation at about 160 px). Each region is sky
//      or not by DETR's share of it and the colour models together, so a sky
//      DETR cut through without an edge is one sky again, and a wall it called
//      half sky is one wall. Both models are fitted again from these labels:
//      DETR's mistakes no longer teach them that stone is a sky colour.
//   3. Per pixel: prior^α × likelihood, the prior DETR's matte blurred wide and
//      kept within 0.05–0.95, so colour overrules it where the two models are
//      clearly apart and it decides where they aren't (a white wall under a
//      white sky).
//   4. Bits of sky under 0.3% of the frame that touch no larger sky are dropped.
//   5. A guided filter (luminance guide) keeps it soft and on the edges.
// People and plants get the guided filter only.

/** The picture: sRGB, 3 bytes a pixel, rows top first. */
export interface Picture {
  width: number;
  height: number;
  rgb: Uint8Array;
}

/** Mattes 0–1, one value a pixel, the picture's size. */
export interface Mattes {
  sky: Float32Array;
  people: Float32Array;
  plants: Float32Array;
}

/** Part of each kept matte's cache key (masks.ts), with MATTE: raise it when the fitting changes. */
export const MATTE_VERSION = 1;

export const MATTE = {
  /** The sky is decided at this long edge at most (the guided filter runs at full size). */
  workEdge: 1024,
  /** The long edge regions are cut at. */
  regionEdge: 160,
  /** Felzenszwalb–Huttenlocher's k, in OKLab units × pixels: larger, larger regions. */
  regionK: 0.5,
  /** The smallest region, as a share of the pixels. */
  regionMin: 0.0015,
  /** Neighbouring regions whose boundary steps less than this (OKLab, mean) are one. */
  regionWeak: 0.01,
  /** How much DETR's share of a region counts against the colour models there. */
  vote: 2,
  /** A region changes DETR's labels (for the models) only in connected bits of at least this share of the frame. */
  relabel: 0.005,
  /** A label counts fully this far from its boundary, as a share of the long edge. */
  sure: 0.02,
  /** The prior where DETR saw sky: its matte blurred by this, as a share of the long edge. */
  priorBlur: 0.03,
  priorLo: 0.05,
  priorHi: 0.95,
  /** Farther than this (a share of the long edge) from DETR's sky, the prior's floor is `deepLo`. */
  deep: 0.01,
  deepLo: 1e-4,
  alpha: 1,
  /** Pixels aren't independent: each one's log-likelihood ratio counts this much in a region's mean… */
  temper: 0.5,
  /** …and this much against the prior per pixel… */
  pixelTemper: 1,
  /** …and at most this, either way. */
  cap: 12,
  /** The height in the frame, as a colour feature: 0 at the top to this at the bottom. */
  height: 0.02,
  /** Variance floors, OKLab and height. */
  floor: [4e-5, 2e-5, 2e-5, 2e-5],
  /** Training samples, about, and EM's rounds. */
  samples: 20000,
  rounds: 8,
  /** A class's flat share of its density: a colour far from both models says nothing. */
  outlier: 0.02,
  /** Sky bits under this share of the frame, touching no larger sky, are dropped… */
  stray: 0.003,
  /** …where "touching" is within this share of the long edge. */
  near: 0.004,
  /** The guided filter's radius as a share of the long edge, and its epsilon. */
  radius: 0.004,
  eps: 1e-3,
};

// --- Colour -------------------------------------------------------------------------

const LIN = new Float32Array(4097);
for (let i = 0; i <= 4096; i++) {
  const c = i / 4096;
  LIN[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}
const lin = (c: number): number => {
  const t = Math.min(4096, Math.max(0, c * 4096));
  const i = Math.min(4095, t | 0);
  return LIN[i] + (LIN[i + 1] - LIN[i]) * (t - i);
};

/** sRGB 0–1, three a pixel, to OKLab, three a pixel. */
export function toOklab(rgb: Float32Array, n: number): Float32Array {
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const r = lin(rgb[3 * i]);
    const g = lin(rgb[3 * i + 1]);
    const b = lin(rgb[3 * i + 2]);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    out[3 * i] = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
    out[3 * i + 1] = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    out[3 * i + 2] = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  }
  return out;
}

/** Rec. 709 luma of the encoded values, 0–1: the guided filter's guide. */
export function lumaOf(pic: Picture): Float32Array {
  const n = pic.width * pic.height;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = (0.2126 * pic.rgb[3 * i] + 0.7152 * pic.rgb[3 * i + 1] + 0.0722 * pic.rgb[3 * i + 2]) / 255;
  return out;
}

// --- Sizes --------------------------------------------------------------------------

export interface Plane {
  data: Float32Array;
  width: number;
  height: number;
}

/** The mean of each f × f block (the last row and column of blocks may be smaller). `c` values a pixel. */
export function shrink(src: ArrayLike<number>, width: number, height: number, c: number, f: number, scale = 1): Plane {
  const w = Math.ceil(width / f);
  const h = Math.ceil(height / f);
  const sum = new Float64Array(w * h * c);
  const cnt = new Float64Array(w * h);
  for (let y = 0; y < height; y++) {
    const row = ((y / f) | 0) * w;
    for (let x = 0; x < width; x++) {
      const o = row + ((x / f) | 0);
      const i = (y * width + x) * c;
      for (let k = 0; k < c; k++) sum[o * c + k] += src[i + k];
      cnt[o]++;
    }
  }
  const data = new Float32Array(w * h * c);
  for (let o = 0; o < w * h; o++) for (let k = 0; k < c; k++) data[o * c + k] = (sum[o * c + k] / cnt[o]) * scale;
  return { data, width: w, height: h };
}

/** A plane shrunk by `f` (as `shrink`) back to width × height, bilinear. */
export function grow(src: Plane, f: number, width: number, height: number): Float32Array {
  const { data, width: w, height: h } = src;
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    const sy = Math.min(h - 1, Math.max(0, (y + 0.5) / f - 0.5));
    const y0 = Math.floor(sy);
    const y1 = Math.min(h - 1, y0 + 1);
    const ty = sy - y0;
    for (let x = 0; x < width; x++) {
      const sx = Math.min(w - 1, Math.max(0, (x + 0.5) / f - 0.5));
      const x0 = Math.floor(sx);
      const x1 = Math.min(w - 1, x0 + 1);
      const tx = sx - x0;
      const top = data[y0 * w + x0] + (data[y0 * w + x1] - data[y0 * w + x0]) * tx;
      const bot = data[y1 * w + x0] + (data[y1 * w + x1] - data[y1 * w + x0]) * tx;
      out[y * width + x] = top + (bot - top) * ty;
    }
  }
  return out;
}

// --- Filters ------------------------------------------------------------------------

/** The mean over a (2r + 1)² box, cut at the picture's edges. */
export function boxMean(src: Float32Array, w: number, h: number, r: number): Float32Array {
  // How many pixels each window holds, along a row and down a column.
  const across = new Float32Array(w);
  for (let x = 0; x < w; x++) across[x] = 1 / (Math.min(w - 1, x + r) - Math.max(0, x - r) + 1);
  const tmp = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const o = y * w;
    let sum = 0;
    for (let x = 0; x <= Math.min(r, w - 1); x++) sum += src[o + x];
    for (let x = 0; x < w; x++) {
      tmp[o + x] = sum * across[x];
      if (x + r + 1 < w) sum += src[o + x + r + 1];
      if (x - r >= 0) sum -= src[o + x - r];
    }
  }
  const out = new Float32Array(w * h);
  const col = new Float64Array(w);
  for (let y = 0; y <= Math.min(r, h - 1); y++) for (let x = 0, o = y * w; x < w; x++) col[x] += tmp[o + x];
  for (let y = 0; y < h; y++) {
    const k = 1 / (Math.min(h - 1, y + r) - Math.max(0, y - r) + 1);
    const o = y * w;
    for (let x = 0; x < w; x++) out[o + x] = col[x] * k;
    if (y + r + 1 < h) for (let x = 0, a = (y + r + 1) * w; x < w; x++) col[x] += tmp[a + x];
    if (y - r >= 0) for (let x = 0, a = (y - r) * w; x < w; x++) col[x] -= tmp[a + x];
  }
  return out;
}

/** About a Gaussian of `sigma` px: three box means. */
export function blur(src: Float32Array, w: number, h: number, sigma: number): Float32Array {
  // Three boxes of radius r have a variance of r(r + 1).
  const r = Math.max(1, Math.round((Math.sqrt(1 + 4 * sigma * sigma) - 1) / 2));
  return boxMean(boxMean(boxMean(src, w, h, r), w, h, r), w, h, r);
}

/** A grey guide ready for He, Sun and Tang's guided filter: its local means and variances at radius r. */
export interface Guide {
  guide: Float32Array;
  width: number;
  height: number;
  r: number;
  eps: number;
  meanI: Float32Array;
  /** 1 / (local variance + eps). */
  inv: Float32Array;
}

export function prepareGuide(guide: Float32Array, width: number, height: number, r: number, eps: number): Guide {
  const n = width * height;
  const meanI = boxMean(guide, width, height, r);
  const ii = new Float32Array(n);
  for (let i = 0; i < n; i++) ii[i] = guide[i] * guide[i];
  const corrII = boxMean(ii, width, height, r);
  const inv = ii;
  for (let i = 0; i < n; i++) inv[i] = 1 / (corrII[i] - meanI[i] * meanI[i] + eps);
  return { guide, width, height, r, eps, meanI, inv };
}

/** `p` through the guided filter, clamped to 0–1. */
export function applyGuide(g: Guide, p: Float32Array): Float32Array {
  const { guide, width: w, height: h, r, meanI, inv } = g;
  const n = w * h;
  const meanP = boxMean(p, w, h, r);
  const ip = new Float32Array(n);
  for (let i = 0; i < n; i++) ip[i] = guide[i] * p[i];
  const corrIP = boxMean(ip, w, h, r);
  const a = ip;
  const b = corrIP;
  for (let i = 0; i < n; i++) {
    const ai = (corrIP[i] - meanI[i] * meanP[i]) * inv[i];
    a[i] = ai;
    b[i] = meanP[i] - ai * meanI[i];
  }
  const ma = boxMean(a, w, h, r);
  const mb = boxMean(b, w, h, r);
  for (let i = 0; i < n; i++) {
    const v = ma[i] * guide[i] + mb[i];
    ma[i] = v < 0 ? 0 : v > 1 ? 1 : v;
  }
  return ma;
}

/** He, Sun and Tang's guided filter of `p` by the grey guide `guide`, clamped to 0–1. */
export function guidedFilter(guide: Float32Array, p: Float32Array, w: number, h: number, r: number, eps: number): Float32Array {
  return applyGuide(prepareGuide(guide, w, h, r, eps), p);
}

// --- Distances ----------------------------------------------------------------------

const FAR = 1e20;

/** Squared distances along one line (Felzenszwalb and Huttenlocher, 2012). */
function edt1(f: Float64Array, n: number, d: Float64Array, v: Int32Array, z: Float64Array): void {
  let k = 0;
  v[0] = 0;
  z[0] = -FAR;
  z[1] = FAR;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = FAR;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    d[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
  }
}

/** Each pixel's distance in px to the nearest pixel where `to` is set (0 there; huge when none is). */
export function distanceTo(to: Uint8Array, w: number, h: number): Float32Array {
  const m = Math.max(w, h);
  const f = new Float64Array(m);
  const d = new Float64Array(m);
  const v = new Int32Array(m);
  const z = new Float64Array(m + 1);
  const grid = new Float64Array(w * h);
  for (let i = 0; i < w * h; i++) grid[i] = to[i] ? 0 : FAR;
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = grid[y * w + x];
    edt1(f, h, d, v, z);
    for (let y = 0; y < h; y++) grid[y * w + x] = d[y];
  }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = grid[y * w + x];
    edt1(f, w, d, v, z);
    for (let x = 0; x < w; x++) out[y * w + x] = Math.sqrt(d[x]);
  }
  return out;
}

/** Each pixel's distance to the nearest pixel with the other label. */
export function distanceToOther(label: Uint8Array, w: number, h: number): Float32Array {
  const inv = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) inv[i] = label[i] ? 0 : 1;
  const toNot = distanceTo(inv, w, h);
  const toSet = distanceTo(label, w, h);
  for (let i = 0; i < w * h; i++) if (!label[i]) toNot[i] = toSet[i];
  return toNot;
}

// --- Regions ------------------------------------------------------------------------

/**
 * Felzenszwalb and Huttenlocher's graph segmentation (2004) of an OKLab plane,
 * 8 neighbours, then regions under `minSize` px joined to their closest
 * neighbour, then neighbours whose shared boundary steps less than `weak` on
 * average joined (the method cuts a smooth gradient, a sky, into bands). Each
 * pixel's region, 0…count − 1.
 */
export function segment(lab: Float32Array, w: number, h: number, k: number, minSize: number, weak = 0): { labels: Int32Array; count: number } {
  const n = w * h;
  const ea = new Int32Array(n * 4);
  const eb = new Int32Array(n * 4);
  const ew = new Float32Array(n * 4);
  let m = 0;
  let most = 0;
  const add = (p: number, q: number) => {
    const dl = lab[3 * p] - lab[3 * q];
    const da = lab[3 * p + 1] - lab[3 * q + 1];
    const db = lab[3 * p + 2] - lab[3 * q + 2];
    const wt = Math.sqrt(dl * dl + da * da + db * db);
    ea[m] = p;
    eb[m] = q;
    ew[m++] = wt;
    if (wt > most) most = wt;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      if (x + 1 < w) add(p, p + 1);
      if (y + 1 < h) {
        add(p, p + w);
        if (x + 1 < w) add(p, p + w + 1);
        if (x > 0) add(p, p + w - 1);
      }
    }
  }
  // Edges by weight: a counting sort is plenty for the order the method needs.
  const BINS = 1 << 16;
  const key = new Int32Array(m);
  const start = new Int32Array(BINS + 1);
  const scale = most > 0 ? (BINS - 1) / most : 0;
  for (let e = 0; e < m; e++) start[(key[e] = Math.round(ew[e] * scale)) + 1]++;
  for (let b = 0; b < BINS; b++) start[b + 1] += start[b];
  const order = new Int32Array(m);
  for (let e = 0; e < m; e++) order[start[key[e]]++] = e;

  const parent = new Int32Array(n);
  const size = new Int32Array(n).fill(1);
  const inner = new Float32Array(n);
  for (let i = 0; i < n; i++) parent[i] = i;
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  const join = (a: number, b: number, wt: number) => {
    if (size[a] < size[b]) [a, b] = [b, a];
    parent[b] = a;
    size[a] += size[b];
    inner[a] = Math.max(inner[a], inner[b], wt);
  };
  for (let i = 0; i < m; i++) {
    const e = order[i];
    const a = find(ea[e]);
    const b = find(eb[e]);
    if (a !== b && ew[e] <= Math.min(inner[a] + k / size[a], inner[b] + k / size[b])) join(a, b, ew[e]);
  }
  for (let i = 0; i < m; i++) {
    const e = order[i];
    const a = find(ea[e]);
    const b = find(eb[e]);
    if (a !== b && (size[a] < minSize || size[b] < minSize)) join(a, b, ew[e]);
  }
  if (weak > 0) {
    const sum = new Map<number, number>();
    const cnt = new Map<number, number>();
    for (let e = 0; e < m; e++) {
      const p = ea[e];
      const q = eb[e];
      if (q !== p + 1 && q !== p + w) continue; // 4 neighbours: a boundary's length in steps
      const a = find(p);
      const b = find(q);
      if (a === b) continue;
      const pair = Math.min(a, b) * n + Math.max(a, b);
      sum.set(pair, (sum.get(pair) ?? 0) + ew[e]);
      cnt.set(pair, (cnt.get(pair) ?? 0) + 1);
    }
    const weakest = [...sum.keys()]
      .map((pair) => ({ pair, mean: sum.get(pair)! / cnt.get(pair)! }))
      .filter((x) => x.mean < weak)
      .sort((x, y) => x.mean - y.mean);
    for (const { pair, mean } of weakest) {
      const a = find(Math.floor(pair / n));
      const b = find(pair % n);
      if (a !== b) join(a, b, mean);
    }
  }
  const labels = new Int32Array(n);
  const id = new Int32Array(n).fill(-1);
  let count = 0;
  for (let i = 0; i < n; i++) {
    const r = find(i);
    if (id[r] < 0) id[r] = count++;
    labels[i] = id[r];
  }
  return { labels, count };
}

// --- Colour models ------------------------------------------------------------------

/** A Gaussian mixture: per component its log weight and norm, mean, and the lower Cholesky factor of its covariance. */
export interface Gmm {
  k: number;
  d: number;
  /** log weight + log of the Gaussian's normalising constant. */
  lead: Float64Array;
  mean: Float64Array;
  chol: Float64Array;
  /** 1 / the factor's diagonal. */
  inv: Float64Array;
}

/** The lower Cholesky factor of a d × d matrix, in place; false where it isn't positive definite. */
function cholesky(a: Float64Array, d: number): boolean {
  for (let j = 0; j < d; j++) {
    let s = a[j * d + j];
    for (let k = 0; k < j; k++) s -= a[j * d + k] * a[j * d + k];
    if (!(s > 0)) return false;
    a[j * d + j] = Math.sqrt(s);
    for (let i = j + 1; i < d; i++) {
      let t = a[i * d + j];
      for (let k = 0; k < j; k++) t -= a[i * d + k] * a[j * d + k];
      a[i * d + j] = t / a[j * d + j];
    }
    for (let k = j + 1; k < d; k++) a[j * d + k] = 0;
  }
  return true;
}

const Z = new Float64Array(16);
const TERMS = new Float64Array(16);

/** log of component c's weight × its density at x[o…o + d]. */
function componentLog(g: Gmm, c: number, x: ArrayLike<number>, o: number): number {
  const { d, mean, chol } = g;
  const L = c * d * d;
  let q = 0;
  for (let i = 0; i < d; i++) {
    let s = x[o + i] - mean[c * d + i];
    for (let j = 0; j < i; j++) s -= chol[L + i * d + j] * Z[j];
    Z[i] = s * g.inv[c * d + i];
    q += Z[i] * Z[i];
  }
  return g.lead[c] - 0.5 * q;
}

/** log p(x) under the mixture, x at `x[o…o + d]`. */
export function gmmLog(g: Gmm, x: ArrayLike<number>, o = 0): number {
  let best = -Infinity;
  for (let c = 0; c < g.k; c++) {
    const t = (TERMS[c] = componentLog(g, c, x, o));
    if (t > best) best = t;
  }
  if (best === -Infinity) return best;
  let s = 0;
  for (let c = 0; c < g.k; c++) s += Math.exp(TERMS[c] - best);
  return best + Math.log(s);
}

/** Per component: Σ w, Σ w x (d), Σ w x xᵀ (d × d). */
const statSize = (d: number): number => 1 + d + d * d;

function accumulate(stats: Float64Array, at: number, d: number, r: number, x: ArrayLike<number>, o: number): void {
  stats[at] += r;
  for (let a = 0; a < d; a++) {
    const ra = r * x[o + a];
    stats[at + 1 + a] += ra;
    for (let b = 0; b <= a; b++) stats[at + 1 + d + a * d + b] += ra * x[o + b];
  }
}

/** The mixture these sums describe (k components of d values), `floor` added to each variance; null with no weight. */
export function gmmFromStats(stats: Float64Array, d: number, k: number, floor: number[]): Gmm | null {
  const size = statSize(d);
  let total = 0;
  for (let c = 0; c < k; c++) total += Math.max(0, stats[c * size]);
  if (!(total > 1e-9)) return null;
  const g: Gmm = { k, d, lead: new Float64Array(k), mean: new Float64Array(k * d), chol: new Float64Array(k * d * d), inv: new Float64Array(k * d) };
  const cov = new Float64Array(d * d);
  for (let c = 0; c < k; c++) {
    const at = c * size;
    const nk = Math.max(0, stats[at]);
    cov.fill(0);
    if (nk > total * 1e-6) {
      for (let a = 0; a < d; a++) g.mean[c * d + a] = stats[at + 1 + a] / nk;
      for (let a = 0; a < d; a++) {
        for (let b = 0; b <= a; b++) {
          cov[a * d + b] = cov[b * d + a] = stats[at + 1 + d + a * d + b] / nk - g.mean[c * d + a] * g.mean[c * d + b];
        }
      }
    }
    for (let a = 0; a < d; a++) cov[a * d + a] += floor[a] ?? floor[floor.length - 1];
    if (!cholesky(cov, d)) for (let a = 0; a < d; a++) for (let b = 0; b < d; b++) cov[a * d + b] = a === b ? Math.sqrt(floor[a] ?? floor[floor.length - 1]) : 0;
    let logDet = 0;
    for (let a = 0; a < d; a++) {
      logDet += Math.log(cov[a * d + a]);
      g.inv[c * d + a] = 1 / cov[a * d + a];
    }
    g.lead[c] = Math.log(Math.max(nk / total, 1e-9)) - logDet - 0.5 * d * Math.log(2 * Math.PI);
    g.chol.set(cov, c * d * d);
  }
  return g;
}

/** Each sample's responsibilities under g, into `resp` (n × k). */
function responsibilities(g: Gmm, x: ArrayLike<number>, n: number, resp: Float64Array): void {
  const { k, d } = g;
  for (let i = 0; i < n; i++) {
    let best = -Infinity;
    for (let c = 0; c < k; c++) {
      TERMS[c] = componentLog(g, c, x, i * d);
      if (TERMS[c] > best) best = TERMS[c];
    }
    let s = 0;
    for (let c = 0; c < k; c++) s += TERMS[c] = Math.exp(TERMS[c] - best);
    for (let c = 0; c < k; c++) resp[i * k + c] = TERMS[c] / s;
  }
}

/**
 * A weighted Gaussian mixture of `k` components over n samples of d values,
 * by EM, started from k slices of equal weight ordered by the first value.
 * `floor` is added to each variance. Null where there's almost no weight.
 */
export function fitGmm(x: Float32Array, wt: Float32Array, n: number, d: number, k: number, iters: number, floor: number[]): Gmm | null {
  let total = 0;
  for (let i = 0; i < n; i++) total += wt[i];
  if (!(total > 1e-6) || n < k * 4) return null;
  const resp = new Float64Array(n * k);
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => x[a * d] - x[b * d]);
  let acc = 0;
  for (const i of order) {
    resp[i * k + Math.min(k - 1, Math.floor(((acc + wt[i] / 2) / total) * k))] = 1;
    acc += wt[i];
  }
  const size = statSize(d);
  const stats = new Float64Array(k * size);
  for (let it = 0; ; it++) {
    stats.fill(0);
    for (let i = 0; i < n; i++) for (let c = 0; c < k; c++) if (resp[i * k + c]) accumulate(stats, c * size, d, wt[i] * resp[i * k + c], x, i * d);
    const g = gmmFromStats(stats, d, k, floor);
    if (!g || it === iters) return g;
    responsibilities(g, x, n, resp);
  }
}

// --- The sky ------------------------------------------------------------------------

const logit = (p: number): number => Math.log(p / (1 - p));
const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/** OKLab and height, four a pixel, for a plane of sRGB 0–1. */
function features(rgb: Float32Array, w: number, h: number): Float32Array {
  const lab = toOklab(rgb, w * h);
  const out = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const hy = (h > 1 ? y / (h - 1) : 0) * MATTE.height;
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      out[4 * i] = lab[3 * i];
      out[4 * i + 1] = lab[3 * i + 1];
      out[4 * i + 2] = lab[3 * i + 2];
      out[4 * i + 3] = hy;
    }
  }
  return out;
}

interface Samples {
  x: Float32Array;
  wt: Float32Array;
  n: number;
}

/**
 * Every step-th pixel with label `want`, weighted by its distance from the
 * labels' boundary and, given `prev`, by how far the colours under those
 * models agree with its label.
 */
function samples(feat: Float32Array, label: Uint8Array, dist: Float32Array, w: number, h: number, want: number, prev?: Models): Samples {
  const full = Math.max(1, MATTE.sure * Math.max(w, h));
  const step = Math.max(1, Math.floor(Math.sqrt((w * h) / MATTE.samples)));
  const xs: number[] = [];
  const ws: number[] = [];
  const flat = flatDensity();
  for (let y = Math.floor(step / 2); y < h; y += step) {
    for (let x = Math.floor(step / 2); x < w; x += step) {
      const i = y * w + x;
      if (label[i] !== want) continue;
      let wt = Math.min(1, dist[i] / full);
      if (prev && wt >= 0.05) {
        const sky = 1 / (1 + Math.exp(-MATTE.temper * ratioAt(prev, feat, 4 * i, flat)));
        wt *= want ? sky : 1 - sky;
      }
      if (wt < 0.05) continue;
      xs.push(feat[4 * i], feat[4 * i + 1], feat[4 * i + 2], feat[4 * i + 3]);
      ws.push(wt);
    }
  }
  return { x: Float32Array.from(xs), wt: Float32Array.from(ws), n: ws.length };
}

interface Models {
  sky: Gmm;
  not: Gmm;
}

/** Sky and not-sky models from labels (1 sky), each sample weighted by its distance from their boundary (and see `samples`). */
function models(feat: Float32Array, label: Uint8Array, w: number, h: number, prev?: Models): Models | null {
  const dist = distanceToOther(label, w, h);
  const skySamples = samples(feat, label, dist, w, h, 1, prev);
  const notSamples = samples(feat, label, dist, w, h, 0, prev);
  const sky = fitGmm(skySamples.x, skySamples.wt, skySamples.n, 4, 3, MATTE.rounds, MATTE.floor);
  const not = fitGmm(notSamples.x, notSamples.wt, notSamples.n, 4, 3, MATTE.rounds, MATTE.floor);
  return sky && not ? { sky, not } : null;
}

/** A class's density: its mixture, with a little of a flat density over all colours and heights. */
function density(g: Gmm, x: ArrayLike<number>, o: number, flat: number): number {
  let p = 0;
  for (let c = 0; c < g.k; c++) p += Math.exp(componentLog(g, c, x, o));
  return (1 - MATTE.outlier) * p + flat;
}

/** The flat part of each class's density. */
const flatDensity = (): number => MATTE.outlier / (0.6 * 0.6 * Math.max(MATTE.height, 1e-3));

/** log p(x | sky) − log p(x | not sky), capped. */
function ratioAt(m: Models, x: ArrayLike<number>, o: number, flat: number): number {
  return clamp(Math.log(density(m.sky, x, o, flat) / density(m.not, x, o, flat)), -MATTE.cap, MATTE.cap);
}

/** ratioAt for every pixel. */
function ratios(feat: Float32Array, n: number, m: Models): Float32Array {
  const out = new Float32Array(n);
  const flat = flatDensity();
  for (let i = 0; i < n; i++) out[i] = ratioAt(m, feat, 4 * i, flat);
  return out;
}

/** The pixels where `on` holds, in connected bits (8 neighbours): each pixel's bit (−1 off) and each bit's size. */
export function components(on: (i: number) => boolean, w: number, h: number): { comp: Int32Array; areas: number[] } {
  const n = w * h;
  const comp = new Int32Array(n).fill(-1);
  const stack = new Int32Array(n);
  const areas: number[] = [];
  for (let s = 0; s < n; s++) {
    if (comp[s] >= 0 || !on(s)) continue;
    const id = areas.length;
    let top = 0;
    let area = 0;
    stack[top++] = s;
    comp[s] = id;
    while (top) {
      const p = stack[--top];
      area++;
      const px = p % w;
      const py = (p - px) / w;
      for (let dy = -1; dy <= 1; dy++) {
        const y = py + dy;
        if (y < 0 || y >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const x = px + dx;
          if (x < 0 || x >= w) continue;
          const q = y * w + x;
          if (comp[q] < 0 && on(q)) {
            comp[q] = id;
            stack[top++] = q;
          }
        }
      }
    }
    areas.push(area);
  }
  return { comp, areas };
}

/**
 * Bits of sky (≥ 0.5, 8 neighbours) under `minArea` px that come no nearer than
 * `near` px to a larger bit are dropped, and every pixel farther than `near`
 * from the sky that's kept goes to 0, in place.
 */
export function dropStray(post: Float32Array, w: number, h: number, minArea: number, near: number): void {
  const n = w * h;
  const { comp, areas } = components((i) => post[i] >= 0.5, w, h);
  const large = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (comp[i] >= 0 && areas[comp[i]] >= minArea) large[i] = 1;
  const toLarge = distanceTo(large, w, h);
  const keep = new Uint8Array(areas.length);
  for (let i = 0; i < n; i++) if (comp[i] >= 0 && toLarge[i] <= near) keep[comp[i]] = 1;
  const kept = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (comp[i] >= 0 && keep[comp[i]]) kept[i] = 1;
  const toKept = distanceTo(kept, w, h);
  for (let i = 0; i < n; i++) if (toKept[i] > near) post[i] = 0;
}

/** The picture's luminance, ready for the guided filter at MATTE's radius and epsilon. */
export function guideFor(pic: Picture): Guide {
  const radius = Math.max(1, Math.round(MATTE.radius * Math.max(pic.width, pic.height)));
  return prepareGuide(lumaOf(pic), pic.width, pic.height, radius, MATTE.eps);
}

/** The sky's matte, decided again by colour with the coarse matte (0–1, the picture's size) as the prior. */
export function refineSky(pic: Picture, coarse: Float32Array, guide = guideFor(pic)): Float32Array {
  const { width: W, height: H } = pic;
  const long = Math.max(W, H);
  const fw = Math.max(1, Math.ceil(long / MATTE.workEdge));
  const rgbW = shrink(pic.rgb, W, H, 3, fw, 1 / 255);
  const { width: w, height: h } = rgbW;
  const nw = w * h;
  const longW = Math.max(w, h);
  const coarseW = shrink(coarse, W, H, 1, fw).data;

  // 1. Models from the coarse matte's own labels.
  const feat = features(rgbW.data, w, h);
  const label = new Uint8Array(nw);
  let skyPx = 0;
  for (let i = 0; i < nw; i++) skyPx += label[i] = coarseW[i] >= 0.5 ? 1 : 0;
  if (skyPx < nw * 0.001) return new Float32Array(W * H);
  const first = models(feat, label, w, h);
  if (!first) return applyGuide(guide, coarse);

  // 2. Regions, each sky or not by DETR's share of it and its colours' mean
  // say, and the models again from those labels.
  const fr = Math.max(1, Math.round(long / MATTE.regionEdge));
  const rgbR = shrink(pic.rgb, W, H, 3, fr, 1 / 255);
  const { width: wr, height: hr } = rgbR;
  const featR = features(rgbR.data, wr, hr);
  const labR = toOklab(rgbR.data, wr * hr);
  const smooth = new Float32Array(wr * hr * 3);
  for (let c = 0; c < 3; c++) {
    const one = boxMean(Float32Array.from({ length: wr * hr }, (_, i) => labR[3 * i + c]), wr, hr, 1);
    for (let i = 0; i < wr * hr; i++) smooth[3 * i + c] = one[i];
  }
  const { labels: region, count } = segment(smooth, wr, hr, MATTE.regionK, Math.max(4, Math.round(MATTE.regionMin * wr * hr)), MATTE.regionWeak);
  const regionOf = (i: number) => {
    const x = i % w;
    const y = (i - x) / w;
    return region[Math.min(hr - 1, Math.floor(((y + 0.5) * fw) / fr)) * wr + Math.min(wr - 1, Math.floor(((x + 0.5) * fw) / fr))];
  };
  const coarseR = shrink(coarse, W, H, 1, fr).data;
  const llrR = ratios(featR, wr * hr, first);
  const share = new Float64Array(count);
  const colour = new Float64Array(count);
  const px = new Float64Array(count);
  for (let i = 0; i < wr * hr; i++) {
    share[region[i]] += coarseR[i];
    colour[region[i]] += llrR[i];
    px[region[i]]++;
  }
  const isSky = new Uint8Array(count);
  for (let r = 0; r < count; r++) {
    isSky[r] = MATTE.vote * logit(clamp(share[r] / px[r], 0.02, 0.98)) + MATTE.temper * (colour[r] / px[r]) >= 0 ? 1 : 0;
  }
  // DETR's label changes only in bits of some size: its region-sized mistakes.
  // A small thing it found (a dome the colour of the sky beside it, a sign)
  // keeps its label, though its region is joined to the sky's.
  const label2 = new Uint8Array(nw);
  for (let i = 0; i < nw; i++) label2[i] = isSky[regionOf(i)];
  const changed = components((i) => label2[i] !== label[i], w, h);
  for (let i = 0; i < nw; i++) if (changed.comp[i] >= 0 && changed.areas[changed.comp[i]] < MATTE.relabel * nw) label2[i] = label[i];
  const second = models(feat, label2, w, h, first) ?? first;

  // 3. Per pixel: the prior and the colours. The prior is DETR's matte blurred
  // wide where DETR saw sky, so the colours easily cut out what its cells
  // missed (a spire, a roof its edge ran past); where it saw something else it
  // is DETR's own, so they take that for sky only where they're clearly the
  // sky's (the dark sky it missed above a roof), not where they're merely like
  // it (a dome the colour of the sky beside it). Deep inside what DETR saw as
  // something else its say is firmer still: there it is rarely wrong.
  const wide = blur(coarseW, w, h, MATTE.priorBlur * longW);
  const llr = ratios(feat, nw, second);
  const post = new Float32Array(nw);
  const toSky = distanceTo(label, w, h);
  const deep = MATTE.deep * longW;
  for (let i = 0; i < nw; i++) {
    const prior = Math.min(wide[i], coarseW[i]);
    const lo = toSky[i] > deep ? MATTE.deepLo : MATTE.priorLo;
    const t = MATTE.alpha * logit(clamp(prior, lo, MATTE.priorHi)) + MATTE.pixelTemper * llr[i];
    post[i] = 1 / (1 + Math.exp(-t));
  }

  // 4. Stray bits of sky.
  dropStray(post, w, h, MATTE.stray * nw, Math.max(1, MATTE.near * longW));

  // 5. Full size, on the edges.
  const full = fw === 1 ? post : grow({ data: post, width: w, height: h }, fw, W, H);
  return applyGuide(guide, full);
}

/** A matte kept soft and on the picture's edges: the guided filter only. */
export function refineSoft(pic: Picture, coarse: Float32Array, guide = guideFor(pic)): Float32Array {
  // Nothing there (DETR's classes are exactly 0 where they're absent): nothing to fit.
  if (!coarse.some((v) => v > 0)) return new Float32Array(coarse.length);
  return applyGuide(guide, coarse);
}

/** All three mattes fitted to the picture. `coarse`: the helper's RGB (R sky, G people, B plants), 3 bytes a pixel, the picture's size. */
export function refineMasks(pic: Picture, coarse: Uint8Array): Mattes {
  const n = pic.width * pic.height;
  if (coarse.length !== n * 3) throw new Error(`mattes are ${coarse.length / 3} px, the picture ${n}`);
  const channel = (c: number) => {
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = coarse[3 * i + c] / 255;
    return out;
  };
  const guide = guideFor(pic);
  return {
    sky: refineSky(pic, channel(0), guide),
    people: refineSoft(pic, channel(1), guide),
    plants: refineSoft(pic, channel(2), guide),
  };
}

/** Three mattes as RGB bytes (R sky, G people, B plants), and each one's share of the picture. */
export function packMattes(m: Mattes): { rgb: Uint8Array; sky: number; people: number; plants: number } {
  const n = m.sky.length;
  const rgb = new Uint8Array(n * 3);
  const sums = [0, 0, 0];
  const chans = [m.sky, m.people, m.plants];
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3; c++) {
      const v = chans[c][i];
      rgb[3 * i + c] = Math.round(clamp(v, 0, 1) * 255);
      sums[c] += v;
    }
  }
  return { rgb, sky: sums[0] / n, people: sums[1] / n, plants: sums[2] / n };
}
