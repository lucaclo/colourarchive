/**
 * Where a caption or title over a photo goes (#217): of the nine places the
 * text can already sit (left, centre or right; top, middle or bottom), the
 * one with the least of the photo's subject under it. The subject comes from
 * the photo's mask (#209), read small. Pure: the page measures the text and
 * reads the mask, this only does the sums.
 *
 * All rectangles are in the page's own units, whatever they are, as long as
 * they're the same for all of them.
 */
import type { Align, VAlign } from './doc';

export interface Rect { x: number; y: number; w: number; h: number }
export interface Spot { align: Align; valign: VAlign }

/** A mask read small: `w` × `h` alpha values (0–255), row by row, over the photo's whole frame. */
export interface MaskGrid { w: number; h: number; alpha: ArrayLike<number> }

/**
 * The text as laid out, before it's placed: its lines' widest and total
 * height, the plate's padding round them (0 with no plate), and the band's
 * extent when the plate runs the full width.
 */
export interface Block { textW: number; textH: number; pad: number; band: { x: number; w: number } | null }

const ALIGNS: readonly Align[] = ['left', 'center', 'right'];
const VALIGNS: readonly VAlign[] = ['top', 'middle', 'bottom'];
/** Every place the layout already offers, top-left first. */
export const SPOTS: readonly Spot[] = VALIGNS.flatMap((valign) => ALIGNS.map((align) => ({ align, valign })));

/** Where the text block lands in `area` for a spot, plate included: what render.ts's drawBlock draws. */
export function spotRect(area: Rect, b: Block, s: Spot): Rect {
  const tx = s.align === 'left' ? area.x : s.align === 'right' ? area.x + area.w - b.textW : area.x + (area.w - b.textW) / 2;
  const ty = s.valign === 'top' ? area.y : s.valign === 'bottom' ? area.y + area.h - b.textH : area.y + (area.h - b.textH) / 2;
  const y = ty - b.pad * 0.8;
  const h = b.textH + b.pad * 1.6;
  if (b.band) return { x: b.band.x, y, w: b.band.w, h };
  return { x: tx - b.pad, y, w: b.textW + b.pad * 2, h };
}

function intersect(a: Rect, b: Rect): Rect | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const w = Math.min(a.x + a.w, b.x + b.w) - x;
  const h = Math.min(a.y + a.h, b.y + b.h) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : null;
}

/** How much of each of `n` equal cells from `start`, `size` long in all, lies in [lo, hi]. */
function cover(n: number, start: number, size: number, lo: number, hi: number): Float64Array {
  const out = new Float64Array(n);
  const step = size / n;
  for (let i = 0; i < n; i++) {
    const a = start + i * step;
    out[i] = Math.max(0, Math.min(hi, a + step) - Math.max(lo, a));
  }
  return out;
}

/**
 * A grid's cells under `rect`, inside `clip`, each value weighted by the area
 * of the cell that lies there: the sum, and the area it was summed over.
 * `frame` is where the photo's whole frame is drawn; the grid is stretched over it.
 */
function weigh(w: number, h: number, value: (i: number) => number, frame: Rect, clip: Rect, rect: Rect): { sum: number; area: number } {
  const r = intersect(rect, clip);
  if (!r || !w || !h) return { sum: 0, area: 0 };
  const cols = cover(w, frame.x, frame.w, r.x, r.x + r.w);
  const rows = cover(h, frame.y, frame.h, r.y, r.y + r.h);
  let sum = 0;
  let area = 0;
  for (let j = 0; j < h; j++) {
    const ry = rows[j];
    if (!ry) continue;
    for (let i = 0; i < w; i++) {
      if (!cols[i]) continue;
      sum += value(j * w + i) * cols[i] * ry;
      area += cols[i] * ry;
    }
  }
  return { sum, area };
}

/**
 * The subject under `rect`, as area weighted by the mask (page units²),
 * counting only what shows inside `clip`.
 */
export const subjectIn = (mask: MaskGrid, frame: Rect, clip: Rect, rect: Rect): number =>
  weigh(mask.w, mask.h, (i) => mask.alpha[i] / 255, frame, clip, rect).sum;

/** The photo read small, on the mask's grid: WCAG relative luminance (0–1) per cell, row by row. */
export interface LumGrid { w: number; h: number; lum: ArrayLike<number> }

/** WCAG relative luminance of an sRGB colour, 0–255 a channel. */
export function pixelLuminance(r: number, g: number, b: number): number {
  const lin = (c: number) => (c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** WCAG's contrast for large text: below this, type on a photo starts to get lost in it. */
export const READABLE = 3;
const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/**
 * How much of the photo under `rect` the text can't stand out from: the share
 * of it, by area, whose contrast with the text's luminance is under 3:1. A
 * share rather than an average, because text is lost where any part of it
 * sits on a matching patch (a bright tube under white letters), even when the
 * box's average contrast is fine.
 */
export function lowContrastIn(photo: LumGrid, text: number, frame: Rect, clip: Rect, rect: Rect): number {
  const { sum, area } = weigh(photo.w, photo.h, (i) => (ratio(photo.lum[i], text) < READABLE ? 1 : 0), frame, clip, rect);
  return area ? sum / area : 0;
}

/** How far a spot is from another: a step across costs 1, a step up or down 3, so text stays on its row when it can. */
const dist = (a: Spot, b: Spot) =>
  Math.abs(ALIGNS.indexOf(a.align) - ALIGNS.indexOf(b.align)) + 3 * Math.abs(VALIGNS.indexOf(a.valign) - VALIGNS.indexOf(b.valign));
const same = (a: Spot, b: Spot) => a.align === b.align && a.valign === b.valign;

/** Subject shares within this of the least count as a tie: 0.2% of the subject that shows. */
const SUBJECT_TIE = 0.002;
/** A spot with no more than this of the subject under it counts as clear of it. */
const SUBJECT_CLEAR = 0.02;
/** Past this much of the subject under the default, getting off the person comes before reading. */
const SUBJECT_COVERED = 0.05;
/** Low-contrast shares within this of each other count as equally readable, so text doesn't move for a sliver. */
const READ_TIE = 0.1;

/** What the photo is like under the text: the photo read small, and the text's own luminance. */
export interface Reading { photo: LumGrid; text: number }

/** One spot's scores: the share of the subject under the text, and the share of the box it can't be read on. */
export interface SpotScore { spot: Spot; subject: number; low: number }

/** Every spot's scores, or null when no subject shows. Without a reading, `low` is 0 everywhere. */
export function scoreSpots(mask: MaskGrid, frame: Rect, clip: Rect, area: Rect, block: Block, read?: Reading | null): SpotScore[] | null {
  const shown = subjectIn(mask, frame, clip, clip);
  if (shown <= 0) return null;
  return SPOTS.map((spot) => {
    const r = spotRect(area, block, spot);
    return { spot, subject: subjectIn(mask, frame, clip, r) / shown, low: read ? lowContrastIn(read.photo, read.text, frame, clip, r) : 0 };
  });
}

/**
 * Where the text goes. First, the spots clear of the subject: within a hair
 * of the least, or with no more than 2% of it under the text. Of those, the
 * most readable (the least of its box under 3:1 with the text). Text never
 * moves somewhere harder to read than the default unless the default covers
 * more than 5% of the subject: then getting off the person comes first. Ties
 * keep `fallback`, the layout's own default; then the least subject; then the
 * nearest to the default (its own row first); then reading order. No subject
 * showing: `fallback`. A plated block (`read` null) is readable anywhere.
 */
export function chooseSpot(mask: MaskGrid, frame: Rect, clip: Rect, area: Rect, block: Block, fallback: Spot, read?: Reading | null): Spot {
  const scores = scoreSpots(mask, frame, clip, area, block, read);
  if (!scores) return fallback;
  const def = scores.find((x) => same(x.spot, fallback))!;
  const least = Math.min(...scores.map((x) => x.subject));
  let pool = scores.filter((x) => x.subject <= least + SUBJECT_TIE || x.subject <= SUBJECT_CLEAR);
  if (def.subject <= SUBJECT_COVERED) pool = pool.filter((x) => x.low <= def.low + 1e-9);
  if (!pool.length) return fallback;
  const bestLow = Math.min(...pool.map((x) => x.low));
  const readable = pool.filter((x) => x.low <= bestLow + READ_TIE);
  if (readable.some((x) => same(x.spot, fallback))) return fallback;
  const bestSubject = Math.min(...readable.map((x) => x.subject));
  const clear = readable.filter((x) => x.subject <= bestSubject + SUBJECT_TIE).map((x) => x.spot);
  return clear.reduce((best, s) => (dist(s, fallback) < dist(best, fallback) ? s : best));
}
