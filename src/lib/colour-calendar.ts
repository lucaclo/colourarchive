/**
 * Insights' colour calendar: the archive as one row per month, newest first,
 * each photo a slice of its own colour in the order it was taken.
 *
 * A month is the stored capture date's own month, read off the UTC ISO string
 * (`2023-03-…`), the same reading the search makes (lib/search-facts.ts), so a
 * row's count is what searching "March 2023" finds. Film is left out for the
 * same reason the search leaves it out: its date is the scanner's.
 */
import type { OKLCH } from './color';

export interface CalendarPhoto {
  id: string;
  medium?: string;
  capturedAt?: string | null;
  oklch: OKLCH;
}

export interface CalendarMonth {
  /** "2023-03" */
  key: string;
  /** "March 2023": what the row says, and what pressing it searches. */
  label: string;
  /** The month's photos in capture order. */
  slices: Array<{ id: string; oklch: OKLCH }>;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
// Only years the search reads as a year (search-facts.ts isYear).
const KEY = /^(19|20)\d\d-(0[1-9]|1[0-2])$/;

/** At most `max` months, newest first; past that the oldest are dropped. */
export function colourCalendar(photos: CalendarPhoto[], max = 60): CalendarMonth[] {
  const byMonth = new Map<string, Array<{ id: string; oklch: OKLCH; at: string; t: number }>>();
  for (const p of photos) {
    if (p.medium === 'film' || !p.capturedAt) continue;
    const key = p.capturedAt.slice(0, 7);
    if (!KEY.test(key)) continue;
    const list = byMonth.get(key) ?? [];
    list.push({ id: p.id, oklch: p.oklch, at: p.capturedAt, t: Date.parse(p.capturedAt) });
    byMonth.set(key, list);
  }
  return [...byMonth.keys()]
    .sort((a, b) => (a < b ? 1 : a > b ? -1 : 0))
    .slice(0, Math.max(0, max))
    .map((key) => {
      const slices = byMonth.get(key)!
        .sort((a, b) => (Number.isNaN(a.t) || Number.isNaN(b.t) ? a.at.localeCompare(b.at) : a.t - b.t))
        .map(({ id, oklch }) => ({ id, oklch }));
      return { key, label: `${MONTHS[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`, slices };
    });
}

/** Equal hard-edged slices, left to right, as one CSS background. */
export function bandBackground(colours: string[]): string {
  if (colours.length === 0) return 'transparent';
  if (colours.length === 1) return colours[0];
  const at = (i: number) => `${+((i / colours.length) * 100).toFixed(3)}%`;
  return `linear-gradient(to right, ${colours.map((c, i) => `${c} ${at(i)} ${at(i + 1)}`).join(', ')})`;
}
