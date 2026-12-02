/**
 * The weight a reference counts with when several are blended (issue #121).
 *
 * The field in the panel says 0.1 to 10, and that's the range everywhere a
 * weight is read: the page, the server and the engine. A value outside it is
 * brought to the nearest end rather than allowed to swamp the blend; one that
 * isn't a positive number at all counts as 1, the same as no weight given.
 */

export const REF_WEIGHT_MIN = 0.1;
export const REF_WEIGHT_MAX = 10;

export function clampRefWeight(weight: unknown): number {
  const w = typeof weight === 'number' ? weight : Number(weight);
  if (!Number.isFinite(w) || w <= 0) return 1;
  return Math.min(REF_WEIGHT_MAX, Math.max(REF_WEIGHT_MIN, w));
}
