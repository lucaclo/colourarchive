// Which loop files a moving photo gets, and their names. Pure; used by the
// renderer (./store.ts). The derivative audit (../derivatives.ts) checks the
// loops each photo declares.

/** Loop widths, like WIDTHS for the stills. Never upscaled. */
export const LOOP_WIDTHS = [960, 1920];

/** A width, or `full` for a still narrower than 960, looped once at its own width. */
export type LoopTag = number | 'full';

/** Mirrors expectedTags in ../derivatives.ts, edge cases included. */
export function expectedLoopTags(sourceWidth: number): LoopTag[] {
  if (!sourceWidth) return [...LOOP_WIDTHS];
  const fits = LOOP_WIDTHS.filter((w) => w <= sourceWidth);
  return fits.length ? fits : ['full'];
}

/** The file in IMG_DIR, beside the still's derivatives. */
export const loopName = (id: string, tag: LoopTag): string => `${id}-loop-${tag}.mp4`;
