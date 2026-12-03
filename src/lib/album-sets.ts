/**
 * What albums work out from their photos (#193, #194, #196, #197, #200): a name
 * for a new one, its order by colour or date, the share of each colour, and the
 * photos in no album yet. Plain data in and out, with nothing from Node, so the
 * pages and the server use the same code. The albums themselves: lib/albums.ts.
 */
import { hexToOklch } from './colour-search';
import { GENRE_LABEL, type Genre } from './types';

/** The length an album's name is held to (lib/albums.ts checks it again). */
export const NAME_MAX = 60;

// --- A name -------------------------------------------------------------------

export interface NamedPhoto {
  genre?: string;
  /** The colour chapter's name. */
  chapter?: string;
  medium?: string;
  /** When it was taken, as the archive keeps it ("2026-08-16T…"). */
  captured?: string;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** The one value every photo has, or '' when they differ or one has none. */
function shared(values: string[]): string {
  return values.length && values.every((v) => v && v === values[0]) ? values[0] : '';
}

/**
 * A name from what the photos share: "Landscape, August 2026". The genre, or the
 * colour chapter without one; then the month and year, or the year alone. A film
 * photo's date is its scan date, so it has none, and the album then has no date.
 * '' when nothing is shared. Never a place: an album can be made public.
 */
export function suggestAlbumName(photos: readonly NamedPhoto[]): string {
  const subject = GENRE_LABEL[shared(photos.map((p) => p.genre ?? '')) as Genre] ?? shared(photos.map((p) => p.chapter ?? ''));
  const taken = photos.map((p) => (p.medium === 'film' ? '' : /^\d{4}-\d{2}/.exec(p.captured ?? '')?.[0] ?? ''));
  const month = shared(taken);
  const when = month ? `${MONTHS[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}` : shared(taken.map((t) => t.slice(0, 4)));
  return clip([subject, when].filter(Boolean).join(', '));
}

const clip = (name: string) => [...name].slice(0, NAME_MAX).join('').trim();

/** An album made from picked colours is named after the chapters they're nearest to. */
export function colourAlbumName(hexes: readonly string[], chapters: readonly { name: string; hex: string }[]): string {
  const known = chapters.flatMap((c) => {
    const at = lab(c.hex);
    return at ? [{ name: c.name, at }] : [];
  });
  const names: string[] = [];
  for (const hex of hexes) {
    const at = lab(hex);
    if (!at || !known.length) continue;
    const near = known.reduce((best, c) => (distance(c.at, at) < distance(best.at, at) ? c : best));
    if (!names.includes(near.name)) names.push(near.name);
  }
  return clip(new Intl.ListFormat('en-GB').format(names));
}
function lab(hex: string): [number, number, number] | null {
  const c = hexToOklch(hex);
  if (!c) return null;
  const h = (c.H * Math.PI) / 180;
  return [c.L, c.C * Math.cos(h), c.C * Math.sin(h)];
}
const distance = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

// --- An order -----------------------------------------------------------------

export interface SortablePhoto {
  id: string;
  /** Its place in the Archive, which runs by colour chapter. */
  rank: number;
  medium?: string;
  captured?: string;
}

/**
 * The album's photos by colour (the Archive's own order) or by date, oldest
 * first. Under Date, film (scan dates) and anything undated follow the rest in
 * the order they already had; so do photos taken at the same moment.
 */
export function sortAlbum<T extends SortablePhoto>(photos: readonly T[], by: 'colour' | 'date'): T[] {
  if (by === 'colour') return [...photos].sort((a, b) => a.rank - b.rank);
  const dated = (p: T) => p.medium !== 'film' && Boolean(p.captured);
  return [
    ...photos.filter(dated).sort((a, b) => (a.captured! < b.captured! ? -1 : a.captured! > b.captured! ? 1 : 0)),
    ...photos.filter((p) => !dated(p)),
  ];
}

// --- Its colours --------------------------------------------------------------

/** How many photos each colour chapter has in an album, in the Archive's order of chapters. */
export function colourShares(chapters: readonly number[]): { chapter: number; count: number }[] {
  const counts = new Map<number, number>();
  for (const c of chapters) counts.set(c, (counts.get(c) ?? 0) + 1);
  return [...counts].map(([chapter, count]) => ({ chapter, count })).sort((a, b) => a.chapter - b.chapter);
}

// --- What's left --------------------------------------------------------------

/** The photos in no album, in the order given. A private album counts. */
export function notInAlbum(ids: readonly string[], albums: readonly { photos: readonly string[] }[]): string[] {
  const inside = new Set(albums.flatMap((a) => a.photos));
  return ids.filter((id) => !inside.has(id));
}
