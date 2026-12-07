// Does this reference suit this photo? (round 18, I3). A look carries best
// between photos in similar light: a grade made for a bright, flat frame
// stretches a dark, hard one past what the sliders can do. One word before
// the numbers, from the two photos' tone: their key (median lightness) and
// spread (5th to 95th percentile of luminance). And when the light differs,
// the references on your own board whose light is nearest yours.
import type { PhotoAnalysis } from './types';

/** Thresholds, set from the bench's real pairs (see light-fit.test.ts and the
 *  round 18 notes): beyond either, the refined match was measurably worse. */
export const KEY_LIMIT = 0.16;
export const SPREAD_LIMIT = 0.42; // |ln(spread ratio)|, about 1.5× either way

export interface Tone { key: number; spread: number }

/** Key and spread from the global region's luminance percentiles (21 values, 0..1). */
export function toneOf(a: Pick<PhotoAnalysis, 'regions'>): Tone | null {
  const p = a.regions.global?.percentiles;
  if (!p || p.length < 21) return null;
  return { key: p[10], spread: Math.max(0.02, p[19] - p[1]) };
}

/** How far apart two photos' light is: 0 is the same; 1 is at a limit. */
export function lightDistance(a: Tone, b: Tone): number {
  return Math.max(Math.abs(a.key - b.key) / KEY_LIMIT, Math.abs(Math.log(a.spread / b.spread)) / SPREAD_LIMIT);
}

export interface LightFit {
  close: boolean;
  /** "Close light" or "Different light". */
  word: string;
  /** Which way, for the line under it: "brighter", "darker", "harder", "softer". */
  how: string[];
  distance: number;
}

export function lightFit(ref: Pick<PhotoAnalysis, 'regions'>, mine: Pick<PhotoAnalysis, 'regions'>): LightFit | null {
  const r = toneOf(ref), m = toneOf(mine);
  if (!r || !m) return null;
  const distance = lightDistance(r, m);
  const close = distance <= 1;
  const how: string[] = [];
  if (Math.abs(r.key - m.key) > KEY_LIMIT) how.push(r.key > m.key ? 'brighter' : 'darker');
  if (Math.abs(Math.log(r.spread / m.spread)) > SPREAD_LIMIT) how.push(r.spread > m.spread ? 'harder' : 'softer');
  return { close, word: close ? 'Close light' : 'Different light', how, distance };
}

/** The references whose light is nearest yours, nearest first; only ones closer than `ref` was. */
export function nearestLight<T extends { id: string; tone: Tone | null }>(mine: Tone, board: T[], than = Infinity, n = 3): T[] {
  return board
    .filter((b): b is T & { tone: Tone } => b.tone !== null)
    .map((b) => ({ b, d: lightDistance(b.tone, mine) }))
    .filter((x) => x.d < than && x.d <= 1)
    .sort((x, y) => x.d - y.d)
    .slice(0, n)
    .map((x) => x.b);
}
