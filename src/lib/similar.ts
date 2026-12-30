import type { Photo } from './types';
import type { OKLCH } from './color';

// Similarity, split into two independent axes so the UI slider can blend them:
//   • composition = DINOv2 embedding (subject/scene + structure) + tonal layout
//     (where light/dark sit) + aspect (orientation).
//   • colour      = colour-layout grid (where hues sit) + dominant colour.
// Both are returned min-max-normalised to [0,1] over the candidate set (0 =
// closest), so the client can compute final = (1-w)·comp + w·colour and re-rank
// live as the slider moves.
//
// Everything below is built around a *group* of references, not a single one
// — submitting several similarly-edited photos together is meant to sharpen
// the colour signal, not blur it. The two axes are aggregated differently on
// purpose:
//   • Colour is compared against the group's own centroid (mean colour grid,
//     mean dominant colour). Different subjects under the same edit disagree
//     on everything else but agree on the grade, so averaging is exactly what
//     should make the *edit* stand out while the per-photo noise cancels out.
//   • Composition is compared against whichever single reference is closest,
//     not an average. There is no such thing as "the average subject" of a
//     portrait and a landscape — blending their embeddings lands on a point
//     in embedding space that corresponds to nothing real, and ranking
//     candidates by distance to nothing is worse than ranking by distance to
//     an actual photo. A candidate counts as compositionally close if it
//     resembles *any* submitted reference.
// `rankSimilar(ref, candidates)` is the single-reference case, defined as
// `rankSimilarGroup([ref], candidates)` — with one reference, "closest of the
// group" and "mean of the group" both collapse to that reference's own
// values, so the two are provably identical rather than merely tested equal.

/** A colour grid is a 4x4 spatial grid, [L,a,b] per cell — see `signature.ts`. */
const GRID_LENGTH = 48;

const dot = (a: number[], b: number[]): number => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
};
const toLab = (o: OKLCH): [number, number, number] => {
  const r = (o.H * Math.PI) / 180;
  return [o.L, o.C * Math.cos(r), o.C * Math.sin(r)];
};
/** Element-wise mean of same-length rows. Undefined for an empty input, never NaN. */
const mean = (rows: number[][]): number[] | undefined => {
  if (!rows.length) return undefined;
  const len = rows[0].length;
  const out = new Array(len).fill(0);
  for (const row of rows) for (let i = 0; i < len; i++) out[i] += row[i] / rows.length;
  return out;
};

export interface SimRow { photo: Photo; comp: number; col: number; }

/** The group's shared colour — the one thing every reference is compared against for `col`. */
interface ColourCentroid {
  /** Mean 4x4 OKLab grid over refs that have a well-formed one; undefined if none do. */
  grid?: number[];
  /** Mean dominant colour, in Lab — `oklch` is never optional, so this always exists. */
  lab: [number, number, number];
}

function colourCentroid(refs: Photo[]): ColourCentroid {
  const grids = refs.map((r) => r.colourGrid).filter((g): g is number[] => Boolean(g) && g!.length === GRID_LENGTH);
  return {
    grid: grids.length ? mean(grids) : undefined,
    lab: mean(refs.map((r) => toLab(r.oklch))) as [number, number, number],
  };
}

/** Cosine distance between two same-length DINOv2 embeddings (0 identical …
 *  2 opposite, assuming the unit vectors ingest already stores). Maximally
 *  far — never a false match — if either is missing or they don't line up. */
export function embeddingDistance(a?: number[], b?: number[]): number {
  if (!a || !b || a.length !== b.length) return 2;
  return 1 - dot(a, b);
}

/**
 * `compRaw` between one candidate and one reference — the composition half of
 * what `rankSimilar` always computed, factored out so the group path can take
 * the closest reference rather than reimplementing the distance math.
 */
function compAgainst(ref: Photo, c: Photo): number {
  const embDist = embeddingDistance(ref.embedding, c.embedding);
  // Tonal layout from the L channel of the 4x4 OKLab grid.
  let toneDist = 0;
  if (ref.colourGrid && c.colourGrid && ref.colourGrid.length === c.colourGrid.length) {
    let sum = 0;
    for (let i = 0; i < 16; i++) {
      const dL = ref.colourGrid[i * 3] - c.colourGrid[i * 3];
      sum += dL * dL;
    }
    toneDist = Math.sqrt(sum);
  }
  // Orientation.
  const arRef = ref.height / (ref.width || 1);
  const arC = c.height / (c.width || 1);
  const aspectDist = Math.abs(Math.log((arC || 1) / (arRef || 1)));

  return 0.6 * embDist + 0.25 * toneDist + 0.15 * aspectDist;
}

/** `colRaw` between one candidate and the group's colour centroid. */
function colAgainst(centroid: ColourCentroid, c: Photo): number {
  // Colour layout from the a/b channels of the 4x4 OKLab grid.
  let colLayout = 0;
  if (centroid.grid && c.colourGrid && c.colourGrid.length === centroid.grid.length) {
    let sum = 0;
    for (let i = 0; i < 16; i++) {
      const da = centroid.grid[i * 3 + 1] - c.colourGrid[i * 3 + 1];
      const db = centroid.grid[i * 3 + 2] - c.colourGrid[i * 3 + 2];
      sum += da * da + db * db;
    }
    colLayout = Math.sqrt(sum);
  }
  // Dominant colour.
  const dc = toLab(c.oklch);
  const domDist = Math.hypot(centroid.lab[0] - dc[0], centroid.lab[1] - dc[1], centroid.lab[2] - dc[2]);

  return 0.65 * colLayout + 0.35 * domDist;
}

/**
 * Rank the archive against a *group* of references meant to share one edit.
 * See the module comment for why colour and composition are aggregated
 * differently — this is not "average everything."
 */
export function rankSimilarGroup(refs: Photo[], candidates: Photo[]): SimRow[] {
  const centroid = colourCentroid(refs);
  const raw = candidates.map((c) => ({
    photo: c,
    compRaw: Math.min(...refs.map((r) => compAgainst(r, c))),
    colRaw: colAgainst(centroid, c),
  }));

  const norm = (vals: number[]) => {
    const lo = Math.min(...vals), hi = Math.max(...vals);
    const d = hi - lo || 1;
    return (v: number) => (v - lo) / d;
  };
  const nc = norm(raw.map((r) => r.compRaw));
  const nk = norm(raw.map((r) => r.colRaw));
  return raw.map((r) => ({ photo: r.photo, comp: nc(r.compRaw), col: nk(r.colRaw) }));
}

/** The single-reference case — literally `rankSimilarGroup` with one reference. */
export function rankSimilar(ref: Photo, candidates: Photo[]): SimRow[] {
  return rankSimilarGroup([ref], candidates);
}

/** Where the archive's "More like this" slider starts, 0 (colour) … 100
 *  (composition): `#arc-similar-w` in index.astro. */
export const SIMILAR_WEIGHT = 60;
/** How many the published lightbox shows (issue #175). */
export const SIMILAR_BAKED = 12;

/** `rankSimilarGroup`'s scores as `/api/similar` sends them, rounded to three
 *  places. The rounding is part of the answer: the Mac's slider blends these
 *  rounded numbers, so a near tie can order differently without it. */
export function similarScores(refs: Photo[], candidates: Photo[]): SimRow[] {
  return rankSimilarGroup(refs, candidates).map((r) => ({
    photo: r.photo,
    comp: Math.round(r.comp * 1000) / 1000,
    col: Math.round(r.col * 1000) / 1000,
  }));
}

/** The order the Mac's "More like this" shows at slider value `weight`:
 *  index.astro's `renderArcSimilar`, the same sum and the same stable sort. */
export function blendSimilar<T extends { comp: number; col: number }>(rows: T[], weight: number): T[] {
  const v = weight / 100;
  return rows
    .map((m) => ({ m, score: v * m.comp + (1 - v) * m.col }))
    .sort((a, b) => a.score - b.score)
    .map((s) => s.m);
}

/**
 * Each published photo's nearest, in the order the Mac shows them at the
 * slider's default, as ids and nothing else: the published lightbox's
 * Similar (issue #175, `/similar.json`). Ranked over the whole store, as
 * `/api/similar` ranks, so the scores are normalised over the same set; a
 * photo the published page doesn't carry is dropped after ranking.
 */
export function bakeSimilar(
  store: Photo[],
  published: string[],
  weight = SIMILAR_WEIGHT,
  count = SIMILAR_BAKED,
): Record<string, string[]> {
  const byId = new Map(store.map((p) => [p.id, p]));
  const shown = new Set(published);
  const lists: Record<string, string[]> = {};
  for (const id of published) {
    const ref = byId.get(id);
    if (!ref) continue;
    const candidates = store.filter((p) => p.id !== id);
    lists[id] = blendSimilar(similarScores([ref], candidates), weight)
      .map((r) => r.photo.id)
      .filter((other) => shown.has(other))
      .slice(0, count);
  }
  return lists;
}

/** How far a group member's colours sit from what the *rest* of the group
 *  agrees on — the raw signal `groupOutliers` thresholds. Exported for the
 *  UI to show *how* far, not just a yes/no flag.
 *
 *  Each member is measured against the centroid of the *other* members, not
 *  one that includes itself. A real photo's own 4x4 grid already carries sky,
 *  shadow and midtone variation across its 16 cells, so a centroid that
 *  includes the very member being checked lets an actual outlier pull that
 *  centroid toward itself and partly hide from its own comparison — measured
 *  against real archive photos, not just clean synthetic ones, that was
 *  enough to mask a genuinely different photo at group sizes as small as
 *  three. Leaving it out of its own baseline is what catches it.
 *
 *  Only reports refs that carry a colour grid, and only once at least two of
 *  them do — with one, there is no "other members" to compare against. */
export function groupColourDistances(refs: Photo[]): Map<string, number> {
  const withGrid = refs.filter((r) => r.colourGrid && r.colourGrid.length === GRID_LENGTH);
  if (withGrid.length < 2) return new Map();
  return new Map(
    withGrid.map((r, i) => {
      const others = withGrid.filter((_, j) => j !== i);
      return [r.id, colAgainst(colourCentroid(others), r)];
    }),
  );
}

/** A distance more than this multiple of the group's *median* is flagged.
 *  Median, not mean, so one genuine outlier does not inflate the very
 *  baseline it is being measured against — the same reasoning as leaving it
 *  out of its own centroid above, applied to the threshold instead of the
 *  distance. Calibrated against real archive photos: two visually agreeing
 *  photos plus one genuinely different one landed around 1.5x on this
 *  measure, not the far larger ratio a clean synthetic example suggests. */
const OUTLIER_FACTOR = 1.45;

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length / 2;
  return sorted.length % 2 ? sorted[Math.floor(mid)] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/**
 * Which references, if any, look like they don't share the rest of the
 * group's edit — flagged so the UI can warn before a mismatched photo
 * quietly drags the colour centroid off target.
 *
 * Needs at least three references carrying a colour grid: with two, "which
 * one is the outlier" has no answer — either could be — and this refuses to
 * assert one rather than guess. (See the project's own rule on that.)
 */
export function groupOutliers(refs: Photo[]): Set<string> {
  const distances = groupColourDistances(refs);
  if (distances.size < 3) return new Set();

  const med = median([...distances.values()]);
  if (!(med > 0)) return new Set();

  const outliers = new Set<string>();
  for (const [id, dist] of distances) if (dist > med * OUTLIER_FACTOR) outliers.add(id);
  return outliers;
}

/** Bottom slice of a board's own pairwise embedding distances counted as
 *  "notably closer than typical" — see `clusterByEmbedding`. Percentile
 *  rather than an absolute distance for the same reason `groupOutliers`
 *  measures against its own group's median rather than a fixed number:
 *  a board of near-identical macro shots and a board of varied street scenes
 *  do not sit at the same scale in embedding space, so a magic constant
 *  would either over- or under-cluster one of them. Unvalidated against real
 *  usage yet — a starting point, tunable once there's a board's worth of
 *  actual clustering results to look at. */
const CLUSTER_PERCENTILE = 0.12;

/**
 * Which items on a board sit closer to each other, in DINOv2 embedding
 * space, than the board's own typical spread — likely near-duplicates or
 * close variations, worth seeing as clusters *before* picking a
 * multi-reference match rather than after. `groupOutliers` only catches a
 * mismatched reference once a group is already committed; this is the same
 * embedding signal turned around, offered earlier.
 *
 * Single-link (union-find): if A is close to B and B is close to C, all
 * three land in one cluster even where A and C alone would not have crossed
 * the threshold — the right call for "which of these are variations of each
 * other," a chain of near-duplicates, not a strict pairwise rule.
 *
 * Items with no embedding are left out entirely, and a "cluster" of exactly
 * one item is not returned — it isn't a cluster, it's everything else on
 * the board. Needs at least two embedded items to compare; with fewer,
 * returns nothing rather than asserting a cluster of one.
 */
export function clusterByEmbedding<T extends { id: string; embedding?: number[] }>(items: T[]): T[][] {
  const withEmb = items.filter((i): i is T & { embedding: number[] } => Boolean(i.embedding?.length));
  if (withEmb.length < 2) return [];

  const dists: number[] = [];
  for (let i = 0; i < withEmb.length; i++) {
    for (let j = i + 1; j < withEmb.length; j++) {
      dists.push(embeddingDistance(withEmb[i].embedding, withEmb[j].embedding));
    }
  }
  const sorted = [...dists].sort((a, b) => a - b);
  const threshold = sorted[Math.min(sorted.length - 1, Math.floor(CLUSTER_PERCENTILE * sorted.length))];

  const parent = new Map<string, string>(withEmb.map((it) => [it.id, it.id]));
  const find = (id: string): string => {
    let root = id;
    while (parent.get(root) !== root) root = parent.get(root)!;
    return root;
  };
  const union = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };
  for (let i = 0; i < withEmb.length; i++) {
    for (let j = i + 1; j < withEmb.length; j++) {
      if (embeddingDistance(withEmb[i].embedding, withEmb[j].embedding) <= threshold) {
        union(withEmb[i].id, withEmb[j].id);
      }
    }
  }

  const groups = new Map<string, T[]>();
  for (const it of withEmb) {
    const root = find(it.id);
    const group = groups.get(root);
    if (group) group.push(it);
    else groups.set(root, [it]);
  }
  return [...groups.values()].filter((g) => g.length > 1);
}
