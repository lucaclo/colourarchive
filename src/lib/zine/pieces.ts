/**
 * Where a cut-out (#218) sits on its page, and how a pointer moves, sizes and
 * turns it. Pure geometry, shared by the renderer (render.ts) and the editor's
 * stage (zine.astro). A cut-out is kept relative to its box (doc.ts CutoutRef):
 * centre as fractions of the box, width as a share of its width, turn in
 * degrees clockwise.
 */
import { CUTOUT_SIZE, type CutoutRef } from './doc';

export interface Box { x: number; y: number; w: number; h: number }
export interface Point { x: number; y: number }

/** A cut-out laid on a box, in the box's pixels. */
export interface Placed { cx: number; cy: number; w: number; h: number; rad: number }

export function placed(c: CutoutRef, box: Box): Placed {
  const w = c.size * box.w;
  return { cx: box.x + c.x * box.w, cy: box.y + c.y * box.h, w, h: (w * c.h) / c.w, rad: (c.turn * Math.PI) / 180 };
}

/** A point in the cut-out's own frame: from its centre, before it was turned. */
export function toLocal(p: Placed, pt: Point): Point {
  const dx = pt.x - p.cx;
  const dy = pt.y - p.cy;
  const cos = Math.cos(-p.rad);
  const sin = Math.sin(-p.rad);
  return { x: dx * cos - dy * sin, y: dx * sin + dy * cos };
}

/** A point given in the cut-out's own frame, back on the box. */
export function fromLocal(p: Placed, l: Point): Point {
  const cos = Math.cos(p.rad);
  const sin = Math.sin(p.rad);
  return { x: p.cx + l.x * cos - l.y * sin, y: p.cy + l.x * sin + l.y * cos };
}

/** Whether a point falls on the cut-out's rectangle (grown by `pad` px each side). */
export function hitPiece(c: CutoutRef, box: Box, pt: Point, pad = 0): boolean {
  const p = placed(c, box);
  const l = toLocal(p, pt);
  return Math.abs(l.x) <= p.w / 2 + pad && Math.abs(l.y) <= p.h / 2 + pad;
}

/** The topmost cut-out under a point (the last drawn), or -1. */
export function pieceAt(list: readonly CutoutRef[], box: Box, pt: Point): number {
  for (let i = list.length - 1; i >= 0; i--) if (hitPiece(list[i], box, pt)) return i;
  return -1;
}

export type Handle = 'size' | 'turn';

/** The two handles of a selected cut-out: a corner to size it, and one above its top edge, `gap` px out, to turn it. */
export function handles(c: CutoutRef, box: Box, gap: number): Record<Handle, Point> {
  const p = placed(c, box);
  return { size: fromLocal(p, { x: p.w / 2, y: p.h / 2 }), turn: fromLocal(p, { x: 0, y: -p.h / 2 - gap }) };
}

/** Which handle a point is on, if either, within `reach` px. */
export function handleAt(c: CutoutRef, box: Box, pt: Point, gap: number, reach: number): Handle | null {
  const h = handles(c, box, gap);
  for (const k of ['size', 'turn'] as const) if (Math.hypot(pt.x - h[k].x, pt.y - h[k].y) <= reach) return k;
  return null;
}

export const clampSize = (size: number): number => Math.min(CUTOUT_SIZE.max, Math.max(CUTOUT_SIZE.min, size));

/** Turned into -180..180. */
export const normTurn = (deg: number): number => {
  const d = ((((deg + 180) % 360) + 360) % 360) - 180;
  return Object.is(d, -0) ? 0 : d;
};

/** The size after dragging the corner from `from` to `to`: grows with the distance from the centre. */
export function sizeByDrag(startSize: number, centre: Point, from: Point, to: Point): number {
  const d0 = Math.hypot(from.x - centre.x, from.y - centre.y);
  if (d0 < 1) return startSize;
  return clampSize((startSize * Math.hypot(to.x - centre.x, to.y - centre.y)) / d0);
}

/** The turn after dragging the turn handle from `from` to `to`, round the centre. */
export function turnByDrag(startTurn: number, centre: Point, from: Point, to: Point): number {
  const a0 = Math.atan2(from.y - centre.y, from.x - centre.x);
  const a1 = Math.atan2(to.y - centre.y, to.x - centre.x);
  return Math.round(normTurn(startTurn + ((a1 - a0) * 180) / Math.PI));
}

/** The centre after a move by (dx, dy) px, kept so some of it stays on the box. */
export function moveBy(c: CutoutRef, box: Box, dx: number, dy: number): { x: number; y: number } {
  const keep = (v: number) => Math.min(1, Math.max(0, v));
  return { x: keep(c.x + dx / box.w), y: keep(c.y + dy / box.h) };
}

/** A new cut-out's size: as big as fits in `share` of the box both ways. */
export function fitSize(w: number, h: number, boxW: number, boxH: number, share = 0.6): number {
  return clampSize(Math.min(share, (share * boxH * w) / (h * boxW)));
}
