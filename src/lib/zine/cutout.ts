/**
 * A photo's subject as a zine cut-out (#218): the pure half. How wide to lift
 * the photo so the subject prints at 300 dpi, where to trim it, and how its
 * edge is cleaned: the alpha pulled in a pixel or two so the pale fringe a
 * bright background leaves on Vision's mask drops out, and the colour of what
 * edge is left unmixed from that background. Kept free of Node so it can be
 * tested on synthetic masks; cutout-make.ts runs it on the Mac.
 */
import { PAPER } from './imposition';

/** Print resolution. */
export const PRINT_DPI = 300;

/**
 * The widest a cut-out can print: across a joined spread (half the sheet's
 * width) on the largest paper the zine prints on. A cut-out's size runs up to
 * the width of the box it sits on, so this is its largest print size.
 */
export const PRINT_MM = Math.max(...Object.values(PAPER).map((p) => p.widthMM / 2));
export const PRINT_PX = Math.round((PRINT_MM / 25.4) * PRINT_DPI);

/** The cover helper reads the photo as one H.264 frame; past this some Macs can't decode it. */
export const LIFT_MAX = 4096;

/** A subject smaller than this share of the picture isn't one (the cover rule's floor). */
export const MIN_SUBJECT = 0.01;

/**
 * How wide to lift the photo so its subject, `subjectW` of the picture's
 * width (0–1), comes out PRINT_PX wide: never more than the photo's own
 * pixels, nor than the helper can read. Even, as the helper wants.
 */
export function liftWidth(srcW: number, subjectW = 1, limit = LIFT_MAX): number {
  const want = Math.ceil(PRINT_PX / Math.min(1, Math.max(subjectW, 1e-3)));
  const w = Math.min(Math.max(2, Math.floor(srcW)), limit, want);
  return Math.max(2, Math.floor(w / 2) * 2);
}

/** The cut-out's own width once trimmed: its pixels, but never past its largest print size. */
export const printWidth = (trimmedW: number): number => Math.max(1, Math.min(Math.round(trimmedW), PRINT_PX));

export interface Box { x: number; y: number; w: number; h: number }

/**
 * The box round everything at or above `threshold` in the alpha, grown by a
 * margin (a share of its longer side, at least `minMargin` px) and kept
 * inside the picture. Null when nothing is there.
 */
export function trimBox(alpha: Uint8Array, w: number, h: number, threshold = 16, margin = 0.02, minMargin = 4): Box | null {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      if (alpha[row + x] < threshold) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  if (x1 < 0) return null;
  const m = Math.max(minMargin, Math.round(Math.max(x1 - x0 + 1, y1 - y0 + 1) * margin));
  const left = Math.max(0, x0 - m);
  const top = Math.max(0, y0 - m);
  const right = Math.min(w - 1, x1 + m);
  const bottom = Math.min(h - 1, y1 + m);
  return { x: left, y: top, w: right - left + 1, h: bottom - top + 1 };
}

/** The share of the picture the subject covers (alpha summed, 0–1). */
export function coverage(alpha: Uint8Array): number {
  let s = 0;
  for (let i = 0; i < alpha.length; i++) s += alpha[i];
  return alpha.length ? s / 255 / alpha.length : 0;
}

/**
 * Pull the alpha in by `radius` px: each pixel takes the least alpha within a
 * disc of that radius. Separable passes would make it a square; a disc keeps
 * a round shoulder round.
 */
export function erodeAlpha(alpha: Uint8Array, w: number, h: number, radius: number): Uint8Array {
  const r = Math.max(0, Math.round(radius));
  if (!r) return alpha.slice();
  const offsets: [number, number][] = [];
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (dx * dx + dy * dy <= r * r + r) offsets.push([dx, dy]);
  const out = new Uint8Array(alpha.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      let m = alpha[i];
      if (m === 0) continue;
      for (const [dx, dy] of offsets) {
        const xx = x + dx;
        const yy = y + dy;
        // Off the picture counts as more of the same: a subject cut by the frame keeps its straight edge.
        const v = xx < 0 || yy < 0 || xx >= w || yy >= h ? alpha[i] : alpha[yy * w + xx];
        if (v < m) { m = v; if (!m) break; }
      }
      out[i] = m;
    }
  }
  return out;
}

/**
 * Steepen the alpha so its soft edge is narrower: below `lo` goes clear,
 * above `hi` solid, linear between. What's left of the half-clear fringe
 * after the erosion drops out without the edge turning jagged.
 */
export function tightenAlpha(alpha: Uint8Array, lo = 40, hi = 235): Uint8Array {
  const out = new Uint8Array(alpha.length);
  const k = 255 / Math.max(1, hi - lo);
  for (let i = 0; i < alpha.length; i++) out[i] = Math.max(0, Math.min(255, Math.round((alpha[i] - lo) * k)));
  return out;
}

/** How far the edge is pulled in at a given output width: a pixel on a screen-sized cut-out, two at print size. */
export const erodeRadius = (outW: number): number => (outW >= 1600 ? 2 : 1);

/**
 * Take the background's colour out of the subject's soft edge. A pixel the
 * mask calls part-subject is a mix, C = aF + (1 - a)B; B is estimated from
 * the clear pixels nearby (a box `radius` px round it), and F solved for.
 * `rgba` is changed in place; its alpha channel isn't read (`alpha` is the
 * mask, before any erosion, as the best guess of the true mix).
 */
export function decontaminate(rgba: Uint8ClampedArray | Uint8Array, alpha: Uint8Array, w: number, h: number, radius = 6): void {
  const n = w * h;
  // Only the plainly clear pixels speak for the background: a mixed one would tint it.
  const weight = new Float32Array(n);
  for (let i = 0; i < n; i++) weight[i] = alpha[i] <= 12 ? 1 : 0;
  const tmp = new Float32Array(n);
  /** A (2r+1)² box sum of `src`, by rows then columns, into `out`. */
  const blur = (src: (i: number) => number, out: Float32Array) => {
    for (let y = 0; y < h; y++) {
      const row = y * w;
      let s = 0;
      for (let x = 0; x <= Math.min(radius, w - 1); x++) s += src(row + x);
      for (let x = 0; x < w; x++) {
        tmp[row + x] = s;
        const add = x + radius + 1;
        const drop = x - radius;
        if (add < w) s += src(row + add);
        if (drop >= 0) s -= src(row + drop);
      }
    }
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let y = 0; y <= Math.min(radius, h - 1); y++) s += tmp[y * w + x];
      for (let y = 0; y < h; y++) {
        out[y * w + x] = s;
        const add = y + radius + 1;
        const drop = y - radius;
        if (add < h) s += tmp[add * w + x];
        if (drop >= 0) s -= tmp[drop * w + x];
      }
    }
  };
  const wsum = new Float32Array(n);
  blur((i) => weight[i], wsum);
  const csum = new Float32Array(n);
  for (let ch = 0; ch < 3; ch++) {
    blur((i) => rgba[i * 4 + ch] * weight[i], csum);
    for (let i = 0; i < n; i++) {
      const a = alpha[i] / 255;
      if (a <= 0.02 || a >= 0.98 || wsum[i] < 0.5) continue;
      const bg = csum[i] / wsum[i];
      rgba[i * 4 + ch] = Math.max(0, Math.min(255, Math.round((rgba[i * 4 + ch] - (1 - a) * bg) / a)));
    }
  }
}

/**
 * The whole edge clean-up on one trimmed cut-out: colour unmixed from the
 * background under the raw mask, then the alpha eroded and tightened.
 * Returns the finished alpha; `rgba`'s colour is changed in place and its
 * alpha channel set.
 */
export function cleanEdge(rgba: Uint8ClampedArray | Uint8Array, raw: Uint8Array, w: number, h: number): Uint8Array {
  decontaminate(rgba, raw, w, h);
  const alpha = tightenAlpha(erodeAlpha(raw, w, h, erodeRadius(w)));
  for (let i = 0; i < alpha.length; i++) {
    rgba[i * 4 + 3] = alpha[i];
    // Nothing shows where it's clear; plain black there keeps the PNG small.
    if (!alpha[i]) rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = 0;
  }
  return alpha;
}
