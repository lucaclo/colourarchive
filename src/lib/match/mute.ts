// See what each move does (round 18, I1). Every move the match makes can be
// switched off: the preview shows the grade without it, and the preset that
// downloads leaves it out, so what you see is what goes into Lightroom. A move
// switched off goes back to Lightroom's neutral, never to some other value.
//
// White balance has no switch: the preset carries it through Color Grading
// (adjustments.ts), so Grading's switch is the one that takes it out. The
// Basic sliders only describe the curve, which is the real move.
import { zeroHsl, type Adjustments } from './adjustments';

export const MOVES = ['tone', 'grading', 'saturation', 'mixer', 'pointColor', 'effects'] as const;
export type Move = (typeof MOVES)[number] | `mask:${number}`;

const isMove = (s: string): s is Move => (MOVES as readonly string[]).includes(s) || /^mask:\d{1,2}$/.test(s);

/** The grade with the switched-off moves taken back to neutral. */
export function withMuted(adj: Adjustments, muted: Iterable<string>): Adjustments {
  const off = new Set([...muted].filter(isMove));
  if (!off.size) return adj;
  const out: Adjustments = structuredClone(adj);
  if (off.has('tone')) {
    out.exposure = 0;
    out.curve = out.curve.map((p) => ({ x: p.x, y: p.x }));
    out.contrast = out.highlights = out.shadows = out.whites = out.blacks = 0;
  }
  if (off.has('grading')) {
    for (const w of ['global', 'shadows', 'midtones', 'highlights'] as const) out.grading[w] = { hue: 0, sat: 0, lum: 0 };
    out.temp = out.tint = 0;
  }
  if (off.has('saturation')) out.vibrance = out.saturation = 0;
  if (off.has('mixer')) out.hsl = zeroHsl();
  if (off.has('pointColor')) out.pointColors = [];
  if (off.has('effects')) {
    out.texture = out.clarity = out.dehaze = out.vignette = 0;
    out.grainAmount = 0;
  }
  out.masks = out.masks.filter((_, i) => !off.has(`mask:${i}`));
  return out;
}

/** The `off` query parameter: "tone,mask:1" → those moves; anything else ignored. */
export function mutedFromParam(raw: string | null | undefined): Move[] {
  return (raw ?? '').split(',').map((s) => s.trim()).filter(isMove).slice(0, 32);
}
