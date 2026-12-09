// The Book's spreads (#219): turning to a spread, a photo whose subject reaches its
// edge lets the subject step out over the white paper for a moment and settle back.
// A copy of the photo cut to its subject by the mask the Mac made
// (lib/motion/cover-mask.ts, as cover-still.ts draws it on the Archive's cover),
// drawn 3% larger and not clipped by the plate, shows at
// once and fades back to nothing over 400 ms, then goes. It grows away from the
// edge it reaches (stepOrigin), so that edge moves out by the whole 3% of the plate. Only opacity and transform
// move. Never under Reduce Motion, never in print: the print PDF is drawn on the Mac
// from book.json (book-print.ts) and never sees the page, and the print stylesheet
// hides the layer (global block in book.astro).

import type { Rect } from '../book-pages';
import { alphaCentroid, cssUrl } from './cover-still';

/** How much larger the subject steps out. */
export const STEP_SCALE = 1.03;
/** How long it takes to settle back. */
export const STEP_MS = 400;
/**
 * Reaching an edge: along the plate's visible edge, more than half subject (alpha
 * over 0.5, past the mask's soft fringe) on at least 2% of the edge's length. At the
 * 200 px the mask is read at, that's four pixels or more along a long edge: a stray
 * fringe pixel or a hair grazing a corner doesn't count; a head, a shoulder or legs
 * cut by the frame (well over 2%) do.
 */
export const REACH_ALPHA = 0.5;
export const REACH_SHARE = 0.02;
/** The mask is read at most this many pixels on its long side. */
const READ_PX = 200;

type Point = { x: number; y: number };
/** A part of a picture: 0–1 of it, left/top to right/bottom. */
export type Crop = { x0: number; y0: number; x1: number; y1: number };
export type Edges = { left: boolean; right: boolean; top: boolean; bottom: boolean };

/** Two rectangles' overlap; null when they don't. */
export function overlap(a: Rect, b: Rect): Rect | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const w = Math.min(a.x + a.w, b.x + b.w) - x;
  const h = Math.min(a.y + a.h, b.y + b.h) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : null;
}

/** What shows of a picture drawn at `box` through `clip` (same units): 0–1 of the picture; null when nothing does. */
export function visibleCrop(box: Rect, clip: Rect): Crop | null {
  const o = overlap(box, clip);
  if (!o || box.w <= 0 || box.h <= 0) return null;
  return { x0: (o.x - box.x) / box.w, y0: (o.y - box.y) / box.h, x1: (o.x + o.w - box.x) / box.w, y1: (o.y + o.h - box.y) / box.h };
}

/** The edges of `crop` the subject reaches, from a w × h RGBA mask framed as the whole picture. */
export function edgeReach(rgba: ArrayLike<number>, w: number, h: number, crop: Crop, share = REACH_SHARE): Edges {
  const clampX = (v: number) => Math.min(w - 1, Math.max(0, v));
  const clampY = (v: number) => Math.min(h - 1, Math.max(0, v));
  // The pixels the crop shows, and its outermost row and column of them.
  const left = clampX(Math.floor(crop.x0 * w));
  const right = clampX(Math.ceil(crop.x1 * w) - 1);
  const top = clampY(Math.floor(crop.y0 * h));
  const bottom = clampY(Math.ceil(crop.y1 * h) - 1);
  const cut = REACH_ALPHA * 255;
  const along = (n: number, at: (i: number) => number) => {
    let hits = 0;
    for (let i = 0; i < n; i++) if (rgba[at(i) * 4 + 3] > cut) hits++;
    return n > 0 && hits / n >= share;
  };
  const cols = right - left + 1;
  const rows = bottom - top + 1;
  return {
    left: along(rows, (i) => (top + i) * w + left),
    right: along(rows, (i) => (top + i) * w + right),
    top: along(cols, (i) => top * w + left + i),
    bottom: along(cols, (i) => bottom * w + left + i),
  };
}

export const reachesAny = (e: Edges): boolean => e.left || e.right || e.top || e.bottom;

/**
 * Where the step grows from, 0–1 of the picture: on the axis of a reached edge, the
 * crop's far edge, so the reached edge moves out by the whole 3% of the plate; on an
 * axis with no reached edge (or both), the subject's centre, kept inside the crop.
 * Two reached edges (bottom and left): the opposite corner.
 */
export function stepOrigin(edges: Edges, centre: Point, crop: Crop): Point {
  const axis = (near: boolean, far: boolean, lo: number, hi: number, c: number) =>
    near && !far ? hi : far && !near ? lo : Math.min(hi, Math.max(lo, c));
  return {
    x: axis(edges.left, edges.right, crop.x0, crop.x1, centre.x),
    y: axis(edges.top, edges.bottom, crop.y0, crop.y1, centre.y),
  };
}

/** A rectangle scaled by s about a point of it (0–1 of it): the point stays where it was. */
export function scaleAbout(r: Rect, at: Point, s: number): Rect {
  const ox = r.x + at.x * r.w;
  const oy = r.y + at.y * r.h;
  return { x: ox - (ox - r.x) * s, y: oy - (oy - r.y) * s, w: r.w * s, h: r.h * s };
}

// ── On the page ─────────────────────────────────────────────────────────────

type MaskRead = { rgba: Uint8ClampedArray; w: number; h: number; centre: Point | null };
const reads = new Map<string, Promise<MaskRead | null>>();

/** A mask's alpha, read once per page at up to READ_PX on its long side, and its subject's centre. */
function readMask(png: string): Promise<MaskRead | null> {
  let read = reads.get(png);
  if (!read) {
    read = (async () => {
      const img = new Image();
      img.src = png;
      await img.decode();
      const k = Math.min(1, READ_PX / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * k));
      const h = Math.max(1, Math.round(img.naturalHeight * k));
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const g = c.getContext('2d', { willReadFrequently: true });
      if (!g || !img.naturalWidth) return null;
      g.drawImage(img, 0, 0, w, h);
      const rgba = g.getImageData(0, 0, w, h).data;
      return { rgba, w, h, centre: alphaCentroid(rgba, w, h) };
    })().catch(() => null); // not published yet, or gone: nothing steps out
    reads.set(png, read);
  }
  return read;
}

/** One plate on a spread: its image, the mask's PNG, and what of it shows on the page. */
export type StepPlate = { id: string; img: HTMLImageElement; png: string; crop: Crop };

const stepping = () =>
  !matchMedia('(prefers-reduced-motion: reduce)').matches && !matchMedia('print').matches;

/**
 * Let the subjects on this spread `row` step out. Each plate whose subject reaches a
 * visible edge gets its layer, in the row (not in the page, which clips), over the
 * plate; it's gone 400 ms later.
 */
export async function stepOut(row: HTMLElement, plates: StepPlate[]): Promise<void> {
  if (!stepping()) return;
  const ease = getComputedStyle(document.documentElement).getPropertyValue('--ease').trim() || 'ease-out';
  await Promise.all(plates.map(async (p) => {
    const mask = await readMask(p.png);
    if (!mask?.centre || !row.isConnected || !p.img.isConnected || !stepping()) return;
    const edges = edgeReach(mask.rgba, mask.w, mask.h, p.crop);
    if (!reachesAny(edges)) return;
    await p.img.decode().catch(() => {});
    const rr = row.getBoundingClientRect();
    const ir = p.img.getBoundingClientRect();
    if (!ir.width || !ir.height) return;
    const layer = document.createElement('div');
    layer.className = 'bs-step';
    layer.setAttribute('aria-hidden', 'true');
    layer.dataset.id = p.id;
    layer.dataset.edges = (Object.keys(edges) as (keyof Edges)[]).filter((k) => edges[k]).join(' ');
    // The plate's own box (the picture's whole frame, as the mask is), in the row.
    layer.style.left = `${ir.left - rr.left}px`;
    layer.style.top = `${ir.top - rr.top}px`;
    layer.style.width = `${ir.width}px`;
    layer.style.height = `${ir.height}px`;
    // The layer is the picture's whole frame, so 0–1 of the picture is 0–1 of the layer.
    const at = stepOrigin(edges, mask.centre, p.crop);
    layer.style.transformOrigin = `${(at.x * 100).toFixed(2)}% ${(at.y * 100).toFixed(2)}%`;
    const url = cssUrl(p.png);
    layer.style.setProperty('-webkit-mask-image', url);
    layer.style.setProperty('mask-image', url);
    const img = document.createElement('img');
    img.alt = '';
    img.src = p.img.currentSrc || p.img.src;
    layer.append(img);
    row.append(layer);
    const run = layer.animate(
      [{ opacity: 1, transform: `scale(${STEP_SCALE})` }, { opacity: 0, transform: 'scale(1)' }],
      { duration: STEP_MS, easing: ease, fill: 'forwards' },
    );
    run.finished.then(() => layer.remove(), () => layer.remove());
  }));
}
