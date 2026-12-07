// Near duplicates at ingest (#111, round 18): a new arrival that looks like a
// photo already in the archive, the same shot or a burst of it, under any
// name. The pairwise test the Book's duplicate groups used before they went
// (2026-12-02); only the test is kept, for Add & remove's "Near duplicate of …".
import { embeddingDistance } from './similar';
import type { Photo } from './types';

/**
 * Embedding distance ceiling for "the same shot, or a burst of it" — an absolute number,
 * not `clusterByEmbedding`'s percentile of the set: a new arrival has no set.
 *
 * Measured against this archive's own 82 photos: a confirmed four-frame
 * burst (same subject, 19:38-19:47, corroborated by EXIF below) sits at
 * 0.047-0.154. The next-closest pair anywhere in the archive was a
 * same-chapter pair shot on two different days 20.5 hours apart — a
 * revisit, not a duplicate, at 0.24. 0.2 sits in the real gap between those
 * two measurements: comfortably above every distance the confirmed burst
 * produced, comfortably below the confirmed false positive. One archive is
 * not a calibration, so treat this the way `CLUSTER_PERCENTILE` in
 * similar.ts is treated — a reasoned starting point, not a proven constant.
 */
const MAX_DUPLICATE_DISTANCE = 0.2;

/**
 * A real burst happens within minutes, not hours — the confirmed burst this
 * was measured against spans nine. Thirty is a generous ceiling on "still
 * the same standing session", chosen so the gate only ever removes a
 * pairing that embedding similarity alone got wrong (see below), never one
 * it got right.
 */
const TIME_WINDOW_MS = 30 * 60 * 1000;

/**
 * With no capture time to confirm a session (film, or EXIF stripped), the
 * colour-and-layout embedding is the only witness, and on its own it pairs
 * places rather than shots: two different beaches (IMG_4797, IMG_4801) and
 * two different temple frames passed it. CLIP, which reads what is in the
 * picture, puts those at 0.84–0.85 and every confirmed burst at 0.81–0.95 —
 * so it can't decide a burst alone either, but where time is silent a
 * demand for 0.9 keeps the near-identical frames and drops the revisits.
 */
const MIN_CLIP_WITHOUT_TIME = 0.9;

const hasTime = (p: Photo): boolean => Boolean(p.exif?.capturedAt) && !Number.isNaN(Date.parse(p.exif!.capturedAt!));

function clipAgrees(a: Photo, b: Photo): boolean {
  if (hasTime(a) && hasTime(b)) return true;   // time already decided it
  const va = a.clipEmbedding, vb = b.clipEmbedding;
  if (!va || !vb || va.length !== vb.length) return true;  // no second witness: as before
  let dot = 0;
  for (let i = 0; i < va.length; i++) dot += va[i] * vb[i];
  return dot >= MIN_CLIP_WITHOUT_TIME;
}

/**
 * Whether two photos' capture times are consistent with the same session —
 * or silently uninformative, which is not the same as consistent, but is
 * treated the same way here because there is no evidence to act on either
 * side. Film carries no real capture time (the scanner's own EXIF, not the
 * subject's), and even digital EXIF is sometimes absent — in both cases this
 * returns true rather than let missing data masquerade as "known different
 * times", which would silently break apart every film duplicate.
 */
function timeCompatible(a: Photo, b: Photo): boolean {
  const ta = a.exif?.capturedAt ? Date.parse(a.exif.capturedAt) : NaN;
  const tb = b.exif?.capturedAt ? Date.parse(b.exif.capturedAt) : NaN;
  if (Number.isNaN(ta) || Number.isNaN(tb)) return true;
  return Math.abs(ta - tb) <= TIME_WINDOW_MS;
}

/**
 * Whether two photos look like the same shot, or a burst of it: close in the
 * embedding, consistent in time, and (where time is silent) agreed by CLIP.
 * Ingest runs it against the archive for a new arrival (issue #111). A photo with no
 * embedding is never a duplicate: there is nothing to compare.
 */
export function isNearDuplicate(a: Photo, b: Photo): boolean {
  if (!a.embedding?.length || !b.embedding?.length) return false;
  return embeddingDistance(a.embedding, b.embedding) <= MAX_DUPLICATE_DISTANCE && timeCompatible(a, b) && clipAgrees(a, b);
}
