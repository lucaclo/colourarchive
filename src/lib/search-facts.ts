/**
 * The archive's search, the part that is known for certain (#190): a month, a
 * year, a camera, a lens, film or digital, a genre, a colour chapter. The picture
 * search (lib/textSearch.ts) compares words with what a photo looks like, so it
 * can't tell what was taken in August, or on what.
 *
 * Facts narrow the photos exactly; whatever is left of the query goes to the
 * picture search. Plain data in and out, so it runs in the page, the published
 * one included.
 */
import { cameraName } from './colophon';
import { GENRE_LABEL, type Genre } from './types';

export interface FactPhoto {
  id: string;
  medium?: string;
  /** When it was taken ("2026-08-16T…"). A film photo has only its scan date, so it's never read. */
  captured?: string;
  camera?: string;
  lens?: string;
  genre?: string;
  /** The colour chapter's name. */
  chapter?: string;
}

export interface Facts {
  /** The photos the facts leave, in the order given; null when the query has none. */
  ids: string[] | null;
  /** What's left for the picture search. */
  rest: string;
  /** Each fact read, in the order typed, for the search to show back. */
  pieces: Piece[];
}

export interface Piece {
  kind: Kind;
  /** Short and as its data writes it: "2025", "Film", "August", "Sony a7C II". */
  label: string;
  /** The query with this fact (and the small words that hung on it) taken out. */
  without: string;
}

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const split = (s: string) => s.split(/[\s,]+/).filter(Boolean);
const wordsOf = (s: string) => split(fold(s));

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
// Words that are only sometimes a month: "flowers that may bloom", "a protest march".
const UNSURE = new Map([...MONTHS.map((m, i) => [m.slice(0, 3), i + 1] as const), ['sept', 9], ['may', 5], ['march', 3]]);
const isYear = (w = '') => /^(19|20)\d\d$/.test(w);

// Dropped beside a fact, so "a boat on film, in August" searches for a boat.
const JOINS = new Set(['a', 'an', 'and', 'at', 'by', 'during', 'from', 'in', 'of', 'on', 'shot', 'taken', 'the', 'with']);
const PHOTOS = new Set(['photo', 'photos', 'photograph', 'photographs', 'picture', 'pictures', 'shots']);

type Test = (p: FactPhoto) => boolean;
type Kind = 'month' | 'year' | 'medium' | 'genre' | 'chapter' | 'camera' | 'lens';
interface Found {
  /** Facts of one kind widen each other ("2025 2026"); kinds narrow each other. */
  kind: Kind;
  words: number;
  test: Test;
  label: string;
  /** Where it starts among the query's words. */
  at?: number;
}
const capital = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);

/** The names the photos' own data holds, as words, each with the photos it fits. */
function namesIn(photos: readonly FactPhoto[]) {
  // `shown` is the same words as the data writes them, for the label.
  const names = new Map<string, { kind: Kind; words: string[]; shown: string[]; test: Test }>();
  const add = (kind: Kind, name: string, test: Test) => {
    const words = wordsOf(name);
    const shown = split(name);
    if (words.length && shown.length === words.length) names.set(`${kind} ${words.join(' ')}`, { kind, words, shown, test });
  };
  for (const p of photos) {
    const { chapter, camera, lens } = p;
    if (chapter) add('chapter', chapter, (x) => x.chapter === chapter);
    if (camera) {
      add('camera', camera, (x) => x.camera === camera);
      // As its maker writes it: "Sony a7C II". An iPhone, not an apple.
      add('camera', cameraName(camera).replace(/^Apple /, ''), (x) => x.camera === camera);
    }
    if (lens) add('lens', lens, (x) => x.lens === lens);
  }
  return [...names.values()];
}

/** How many of the query's words from `at` run along this camera or lens name, and from which of its words. */
function run(query: string[], at: number, name: string[]): { n: number; from: number } {
  let best = { n: 0, from: 0 };
  for (let from = 0; from < name.length; from++) {
    let n = 0;
    while (at + n < query.length && same(query[at + n], name[from + n])) n++;
    // One word is enough only when it names the thing: its maker, or a model or
    // length with a number in it. "Zoom", "macro" and "G" are in many names.
    const known = n > 1 || (n === 1 && ((from === 0 && /^\p{L}{3,}$/u.test(name[0])) || /^(?=.*\d).{2,}$/.test(name[from])));
    if (known && n > best.n) best = { n, from };
  }
  return best;
}
const same = (typed: string, word: string | undefined) => word !== undefined && (typed === word || `${typed}mm` === word);

export function readFacts(query: string, photos: readonly FactPhoto[]): Facts {
  const typed = query.replace(/\b35 ?mm film\b/gi, 'film').replace(/(\d) mm\b/gi, '$1mm').split(/[\s,]+/).filter(Boolean);
  const words = typed.map(fold);
  const names = namesIn(photos);
  const month = (n: number): Test => (p) => p.medium !== 'film' && Number(p.captured?.slice(5, 7)) === n;

  const monthName = (n: number) => capital(MONTHS[n - 1]);

  function at(i: number): Found | null {
    const w = words[i];
    let best: Found | null = null;
    const matching: typeof names = [];
    for (const name of names) {
      const { n, from } = name.kind === 'chapter'
        ? { n: name.words.every((x, k) => x === words[i + k]) ? name.words.length : 0, from: 0 }
        : run(words, i, name.words);
      if (!n || (best && (n < best.words || (n === best.words && name.kind !== best.kind)))) continue;
      const label = name.shown.slice(from, from + n).join(' ');
      if (!best || n > best.words) { matching.length = 0; best = { kind: name.kind, words: n, test: () => false, label }; }
      // As its maker writes it ("Sony", not the file's "SONY") when there's a choice.
      else if (best.label === best.label.toUpperCase() && label !== label.toUpperCase()) best.label = label;
      matching.push(name);
    }
    if (best) return { ...best, test: (p) => matching.some((m) => m.test(p)) };
    if (w === 'film' || w === 'digital') return { kind: 'medium', words: 1, test: (p) => p.medium === w, label: capital(w) };
    for (const [genre, label] of Object.entries(GENRE_LABEL) as [Genre, string][]) {
      if (w === fold(label) || w === `${fold(label)}s`) return { kind: 'genre', words: 1, test: (p) => p.genre === genre, label };
    }
    if (isYear(w)) return { kind: 'year', words: 1, test: (p) => p.medium !== 'film' && Boolean(p.captured?.startsWith(w)), label: w };
    const sure = UNSURE.has(w) ? 0 : MONTHS.indexOf(w) + 1;
    const maybe = UNSURE.get(w);
    if (sure) return { kind: 'month', words: 1, test: month(sure), label: monthName(sure) };
    if (maybe && (isYear(words[i + 1]) || isYear(words[i - 1]) || ['in', 'from', 'during'].includes(words[i - 1]))) {
      return { kind: 'month', words: 1, test: month(maybe), label: monthName(maybe) };
    }
    return null;
  }

  const found: Found[] = [];
  const left: boolean[] = words.map(() => true);
  for (let i = 0; i < words.length;) {
    const fact = at(i);
    if (fact) {
      found.push({ ...fact, at: i });
      left.fill(false, i, i + fact.words);
    }
    i += fact?.words ?? 1;
  }
  const small = (i: number) => JOINS.has(words[i]) || PHOTOS.has(words[i]);
  // "May" alone, or among nothing but facts, is the month.
  for (const [i, w] of words.entries()) {
    const n = w.length > 3 || w === 'may' ? UNSURE.get(w) : undefined;
    if (!n || !left[i] || words.some((_, k) => k !== i && left[k] && !small(k))) continue;
    found.push({ kind: 'month', words: 1, test: month(n), label: monthName(n), at: i });
    left[i] = false;
  }
  if (!found.length) return { ids: null, rest: query.trim(), pieces: [] };

  for (let i = words.length - 1; i >= 0; i--) if (left[i] && small(i) && left[i + 1] === false) left[i] = false;
  for (let i = 0; i < words.length; i++) if (left[i] && PHOTOS.has(words[i]) && left[i - 1] === false) left[i] = false;
  // And the small words that follow one: "portrait of a dog" looks like "dog".
  for (let i = 1; i < words.length; i++) if (left[i] && small(i) && left[i - 1] === false && left.slice(i + 1).some((l, k) => l && !small(i + 1 + k))) left[i] = false;

  const kinds = [...new Set(found.map((f) => f.kind))];
  const ids = photos.filter((p) => kinds.every((kind) => found.some((f) => f.kind === kind && f.test(p)))).map((p) => p.id);
  return { ids, rest: typed.filter((_, i) => left[i]).join(' '), pieces: piecesOf(found, typed, left) };
}

/** Each fact with what the query would be without it: its words, and the small ones dropped beside it. */
function piecesOf(found: Found[], typed: string[], left: boolean[]): Piece[] {
  const inFact = typed.map(() => false);
  for (const f of found) inFact.fill(true, f.at ?? 0, (f.at ?? 0) + f.words);
  const dropped = (i: number) => i >= 0 && i < typed.length && !left[i] && !inFact[i];
  return [...found].sort((a, b) => (a.at ?? 0) - (b.at ?? 0)).map((f) => {
    let from = f.at ?? 0;
    let to = from + f.words;
    while (dropped(from - 1)) from--;
    // Only "photos" hangs on the fact before it; "in" belongs to the one after.
    while (dropped(to) && PHOTOS.has(fold(typed[to]))) to++;
    const rest = [...typed.slice(0, from), ...typed.slice(to)];
    // Nothing left dangling at the start: "portrait of a dog" without Portrait is "a dog".
    while (rest.length > 1 && JOINS.has(fold(rest[0])) && fold(rest[0]) !== 'a' && fold(rest[0]) !== 'an' && fold(rest[0]) !== 'the') rest.shift();
    return { kind: f.kind, label: f.label, without: rest.join(' ') };
  });
}
