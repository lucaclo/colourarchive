// A moving photo's recipe: which stretch of the clip loops, and which frame is
// the still. Pure, so the clamping is tested on its own.
//
// The loop is seamless by a crossfade, not by playing back and forth: the
// segment's last C seconds fade into its first C, so one pass lasts L − C.
// Slow plays it at half speed: one pass lasts 2(L − C), and MAX_LOOP counts that.

export interface Recipe {
  /** Seconds into the clip. */
  start: number;
  end: number;
  still: number;
  /** Half speed (frames made by macOS, ./smooth.ts). Kept only when true. */
  slow?: boolean;
}

export interface LoopPlan extends Recipe {
  /** L = end − start. */
  length: number;
  /** C, the crossfade. */
  crossfade: number;
  /** L − C: one pass of the finished loop. */
  output: number;
  /** L − 2C: where the crossfade starts in the segment after its first C. */
  offset: number;
}

export const MIN_LOOP = 1;
export const MAX_LOOP = 8;
/** How much longer Slow plays a loop. */
export const SLOW = 2;

/** The longest stretch of the clip a loop takes: MAX_LOOP once played, slowed or not. */
export const maxSpan = (slow = false): number => (slow ? MAX_LOOP / SLOW : MAX_LOOP);
/** A stretch of the clip as long as it plays. */
export const shownLength = (span: number, slow = false): number => (slow ? span * SLOW : span);

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const ms = (n: number) => Math.round(n * 1000) / 1000;
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** A staging token or a photo id: 16 hex characters, checked before any path join. */
export const isToken = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{16}$/.test(v);

export const crossfadeFor = (length: number): number => ms(clamp(0.2 * length, 0.25, 1.0));

/**
 * Clamp a recipe to a clip `duration` seconds long. Null when any number is
 * missing or not finite, or the clip is shorter than the shortest loop.
 * The loop is kept within MIN_LOOP..maxSpan by moving its end; at the very
 * end of the clip the start gives way instead. `slow` is true or left out.
 */
export function normaliseRecipe(input: unknown, duration: number): LoopPlan | null {
  if (!finite(duration) || duration < MIN_LOOP || !input || typeof input !== 'object') return null;
  const { start: s, end: e, still: t, slow } = input as Record<string, unknown>;
  if (!finite(s) || !finite(e) || !finite(t)) return null;
  const start = ms(Math.min(clamp(s, 0, duration), duration - MIN_LOOP));
  const end = ms(clamp(clamp(e, 0, duration), start + MIN_LOOP, Math.min(start + maxSpan(slow === true), duration)));
  const still = ms(clamp(t, 0, duration));
  const length = ms(end - start);
  const crossfade = crossfadeFor(length);
  return {
    start, end, still, ...(slow === true ? { slow: true } : {}),
    length, crossfade, output: ms(length - crossfade), offset: ms(length - 2 * crossfade),
  };
}

export const defaultRecipe = (duration: number): Recipe => ({ start: 0, end: Math.min(4, duration), still: 0 });
