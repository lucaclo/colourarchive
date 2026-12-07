// Give it company (round 18, B3). When a page is being filled, the photos that
// pair with the facing page come first: three that sit close to it in colour
// and light, and one opposite, the same shape in another colour (the Book's
// rhyme, book-rhythm.ts). Scores come from /api/similar, 0 the closest.
import { pickRhymes, type SimilarRow } from '../book-rhythm';

export interface Pairs<T extends SimilarRow> { close: T[]; opposite: T | null }

export function pairsFor<T extends SimilarRow>(rows: T[], usable: (id: string) => boolean, n = 3): Pairs<T> {
  const pool = rows.filter((r) => usable(r.id));
  const close = [...pool].sort((a, b) => a.col - b.col).slice(0, n);
  const taken = new Set(close.map((r) => r.id));
  const opposite = pickRhymes(pool.filter((r) => !taken.has(r.id)), 1)[0] ?? null;
  return { close, opposite };
}
