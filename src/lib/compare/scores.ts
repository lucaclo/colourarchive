// Compare grades (#231, 0.4): Luca's blind picks between two Recolour grades
// become the target. Each pick is one comparison between two versions; the
// versions get Bradley–Terry strengths (P(i over j) = p_i / (p_i + p_j)),
// fitted by Hunter's MM algorithm (2004), with 95% intervals by bootstrap
// over the picks.
//
//   - "Same" counts half a win to each side.
//   - Each version also plays `prior` games against a stand-in of strength 1
//     and wins half of them (default 1 game). That keeps a version never
//     picked, or a round all one way, finite instead of 0 or Infinity, and
//     joins up versions never compared with each other. 0 is the plain
//     maximum likelihood fit, where a version that never wins goes to 0.
//   - Strengths are scaled at the end so their geometric mean is 1: above 1
//     is picked more than the average version, below 1 less.
// Pure functions; the random numbers are seeded, so a round's scores read
// the same each time.

export type Outcome = 'a' | 'b' | 'same';

/** One pick between versions `a` and `b`. */
export interface Choice {
  a: string;
  b: string;
  pick: Outcome;
}

export interface FitOptions {
  /** Games each version plays against a stand-in of strength 1, half won. Default 1. */
  prior?: number;
  /** Stop when no strength moves by more than this (in log). */
  tolerance?: number;
  maxSweeps?: number;
}

export interface Score {
  version: string;
  strength: number;
  /** The interval's ends, `level` (95%) of the resamples between them. */
  low: number;
  high: number;
}

export interface ScoreOptions extends FitOptions {
  /** Default 1000. */
  resamples?: number;
  seed?: number | string;
  /** Default 0.95. */
  level?: number;
}

/** Below this a strength counts as this (only reached with `prior` 0). */
const FLOOR = 1e-12;

/** Mulberry32, seeded by a number or a string (FNV-1a). Numbers in [0, 1). */
export function seeded(seed: number | string): () => number {
  let s: number;
  if (typeof seed === 'number') s = seed >>> 0;
  else {
    s = 0x811c9dc5;
    for (let i = 0; i < seed.length; i++) s = Math.imul(s ^ seed.charCodeAt(i), 0x01000193) >>> 0;
  }
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A shuffled copy (Fisher–Yates). */
export function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** The picks as indices: who played, and how much of the game `a` won. */
interface Indexed {
  versions: string[];
  ia: Int32Array;
  ib: Int32Array;
  /** 1, 0, or 0.5 for "same". */
  wonA: Float64Array;
}

function indexed(choices: readonly Choice[], versions?: readonly string[]): Indexed {
  const list = versions ? [...versions] : [];
  const at = new Map(list.map((v, i) => [v, i]));
  if (!versions) {
    for (const c of choices) for (const v of [c.a, c.b]) if (!at.has(v)) { at.set(v, list.length); list.push(v); }
  }
  // A pick naming a version not in the list, or a version against itself, is left out.
  const kept = choices.filter((c) => at.has(c.a) && at.has(c.b) && c.a !== c.b && (c.pick === 'a' || c.pick === 'b' || c.pick === 'same'));
  const ia = new Int32Array(kept.length), ib = new Int32Array(kept.length), wonA = new Float64Array(kept.length);
  kept.forEach((c, k) => {
    ia[k] = at.get(c.a)!;
    ib[k] = at.get(c.b)!;
    if (c.pick === 'a') wonA[k] = 1;
    else if (c.pick === 'same') wonA[k] = 0.5;
  });
  return { versions: list, ia, ib, wonA };
}

/**
 * Strengths from wins and games (games[i * n + j] between i and j), by MM
 * with the stand-in at strength 1, then scaled to a geometric mean of 1.
 */
function fit(n: number, wins: Float64Array, games: Float64Array, prior: number, tolerance: number, maxSweeps: number): Float64Array {
  const p = new Float64Array(n).fill(1);
  for (let sweep = 0; sweep < maxSweeps; sweep++) {
    let moved = 0;
    for (let i = 0; i < n; i++) {
      let below = prior / (p[i] + 1);
      for (let j = 0; j < n; j++) if (j !== i && games[i * n + j] > 0) below += games[i * n + j] / (p[i] + p[j]);
      const w = wins[i] + prior / 2;
      const next = below > 0 ? Math.max(FLOOR, w / below) : 1;
      moved = Math.max(moved, Math.abs(Math.log(next / p[i])));
      p[i] = next;
    }
    if (moved < tolerance) break;
  }
  let logMean = 0;
  for (let i = 0; i < n; i++) logMean += Math.log(p[i]) / n;
  const scale = Math.exp(-logMean);
  for (let i = 0; i < n; i++) p[i] *= scale;
  return p;
}

function tally(x: Indexed, take: (k: number) => number, count: number) {
  const n = x.versions.length;
  const wins = new Float64Array(n);
  const games = new Float64Array(n * n);
  for (let m = 0; m < count; m++) {
    const k = take(m);
    const a = x.ia[k], b = x.ib[k], w = x.wonA[k];
    // "Same" is half a win to each side.
    wins[a] += w;
    wins[b] += 1 - w;
    games[a * n + b]++;
    games[b * n + a]++;
  }
  return { wins, games };
}

/**
 * Bradley–Terry strengths, by version: `versions` in that order (each gets
 * one, picked or not), else every version the picks name.
 */
export function strengths(choices: readonly Choice[], versions?: readonly string[], opts: FitOptions = {}): Record<string, number> {
  const x = indexed(choices, versions);
  const { wins, games } = tally(x, (k) => k, x.ia.length);
  const p = fit(x.versions.length, wins, games, opts.prior ?? 1, opts.tolerance ?? 1e-10, opts.maxSweeps ?? 10_000);
  return Object.fromEntries(x.versions.map((v, i) => [v, p[i]]));
}

/** The q-th quantile of sorted values, read between neighbours. */
function quantile(sorted: Float64Array, q: number): number {
  if (!sorted.length) return NaN;
  const at = Math.min(sorted.length - 1, Math.max(0, q * (sorted.length - 1)));
  const lo = Math.floor(at), hi = Math.min(sorted.length - 1, lo + 1);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (at - lo);
}

/**
 * Strengths with intervals: the picks resampled with replacement
 * `resamples` times, each fitted again, and the middle `level` of each
 * version's strengths kept. With no picks every version is 1, 1 to 1.
 */
export function scores(choices: readonly Choice[], versions?: readonly string[], opts: ScoreOptions = {}): Score[] {
  const x = indexed(choices, versions);
  const n = x.versions.length;
  const prior = opts.prior ?? 1;
  const point = strengths(choices, x.versions, opts);
  const count = x.ia.length;
  const resamples = count ? Math.max(1, Math.floor(opts.resamples ?? 1000)) : 0;
  const random = seeded(opts.seed ?? 1);
  const draws = Array.from({ length: n }, () => new Float64Array(resamples));
  for (let r = 0; r < resamples; r++) {
    const { wins, games } = tally(x, () => Math.floor(random() * count), count);
    const p = fit(n, wins, games, prior, opts.tolerance ?? 1e-8, opts.maxSweeps ?? 2000);
    for (let i = 0; i < n; i++) draws[i][r] = p[i];
  }
  const tail = (1 - (opts.level ?? 0.95)) / 2;
  return x.versions.map((version, i) => {
    const s = point[version];
    if (!resamples) return { version, strength: s, low: s, high: s };
    const sorted = draws[i].sort();
    return { version, strength: s, low: quantile(sorted, tail), high: quantile(sorted, 1 - tail) };
  });
}
