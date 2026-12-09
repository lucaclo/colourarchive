// Where the subject PNG (./still-mask.ts, from POST /api/motion/subject) goes on
// the maker's brush canvas. Both are the whole video frame, so it nearly always
// fills it exactly; when the mask's even rounding leaves the two a pixel apart,
// it is drawn as the still mask is meant to be: cover, centred. Pure, so the
// scaling is tested on its own.

export interface Rect { x: number; y: number; w: number; h: number }

/** The mask (mw × mh) drawn over a canvas of cw × ch: cover, centred. */
export function subjectRect(mw: number, mh: number, cw: number, ch: number): Rect {
  if (!(mw > 0 && mh > 0 && cw > 0 && ch > 0)) return { x: 0, y: 0, w: cw, h: ch };
  const k = Math.max(cw / mw, ch / mh);
  const w = mw * k;
  const h = mh * k;
  return { x: (cw - w) / 2, y: (ch - h) / 2, w, h };
}
