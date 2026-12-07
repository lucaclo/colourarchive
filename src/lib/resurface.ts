// Two quiet ways back into old work (round 18, A3). Both are rules a person can
// predict, not picks: nothing here is chosen by a model, and the home page
// never changes. They open like albums, from the brand menu.

/** This day and month in other years, a week either side so it is rarely empty. */
export const THIS_DAY_SPAN = 7;
/** Opened in the viewer within this many days counts as seen lately. */
export const SEEN_DAYS = 90;
/** At most this many in Not seen lately, spread evenly across the archive. */
export const NOT_SEEN_MAX = 24;

export const MADE = { thisDay: 'this-day', notSeen: 'not-seen-lately' } as const;

const DAY = 86_400_000;

/** Days between two dates' month and day, ignoring the year, across New Year too. */
export function dayGap(a: Date, b: Date): number {
  const at = (d: Date, y: number) => Date.UTC(y, d.getUTCMonth(), d.getUTCDate());
  const y = b.getUTCFullYear();
  return Math.min(...[y - 1, y, y + 1].map((yy) => Math.abs(at(a, yy) - at(b, y)) / DAY));
}

export interface Dated { id: string; capturedAt?: string | null }

/** Photos from this day in earlier years: nearest day first, then newest year. */
export function thisDay(photos: Dated[], today: Date, span = THIS_DAY_SPAN): string[] {
  return photos
    .flatMap((p) => {
      if (!p.capturedAt) return [];
      const d = new Date(p.capturedAt);
      if (Number.isNaN(d.getTime()) || d.getUTCFullYear() >= today.getUTCFullYear()) return [];
      const gap = dayGap(d, today);
      return gap <= span ? [{ id: p.id, gap, year: d.getUTCFullYear() }] : [];
    })
    .sort((a, b) => a.gap - b.gap || b.year - a.year)
    .map((p) => p.id);
}

/**
 * The photos opened least recently in the viewer: ones last opened longest ago
 * first, then ones never opened, in archive order. More than `max`, and they
 * are taken evenly across that order so it isn't one chapter.
 */
export function notSeenLately(ids: string[], seen: Record<string, string>, now: Date, days = SEEN_DAYS, max = NOT_SEEN_MAX): string[] {
  const cut = now.getTime() - days * DAY;
  const old = ids.filter((id) => seen[id] && Date.parse(seen[id]) < cut).sort((a, b) => Date.parse(seen[a]) - Date.parse(seen[b]));
  const never = ids.filter((id) => !seen[id]);
  const spread = (xs: string[], n: number) => (xs.length <= n ? xs : Array.from({ length: n }, (_, i) => xs[Math.floor((i * xs.length) / n)]));
  const first = old.slice(0, max);
  return [...first, ...spread(never, max - first.length)];
}
