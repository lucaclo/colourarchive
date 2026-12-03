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
}

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const wordsOf = (s: string) => fold(s).split(/[\s,]+/).filter(Boolean);

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
// Words that are only sometimes a month: "flowers that may bloom", "a protest march".
const UNSURE = new Map([...MONTHS.map((m, i) => [m.slice(0, 3), i + 1] as const), ['sept', 9], ['may', 5], ['march', 3]]);
const isYear = (w = '') => /^(19|20)\d\d$/.test(w);

// Dropped beside a fact, so "a boat on film, in August" searches for a boat.
const JOINS = new Set(['a', 'an', 'and', 'at', 'by', 'during', 'from', 'in', 'of', 'on', 'shot', 'taken', 'the', 'with']);
const PHOTOS = new Set(['photo', 'photos', 'photograph', 'photographs', 'picture', 'pictures', 'shots']);

type Test = (p: FactPhoto) => boolean;
interface Found {
  /** Facts of one kind widen each other ("2025 2026"); kinds narrow each other. */
  kind: 'month' | 'year' | 'medium' | 'genre' | 'chapter' | 'camera' | 'lens';
  words: number;
  test: Test;
}

/** The names the photos' own data holds, as words, each with the photos it fits. */
function namesIn(photos: readonly FactPhoto[]) {
  const names = new Map<string, { kind: Found['kind']; words: string[]; test: Test }>();
  const add = (kind: Found['kind'], name: string, test: Test) => {
    const words = wordsOf(name);
    if (words.length) names.set(`${kind} ${words.join(' ')}`, { kind, words, test });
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

/** How many of the query's words from `at` run along this camera or lens name. */
function run(query: string[], at: number, name: string[]): number {
  let best = 0;
  for (let from = 0; from < name.length; from++) {
    let n = 0;
    while (at + n < query.length && same(query[at + n], name[from + n])) n++;
    // One word is enough only when it names the thing: its maker, or a model or
    // length with a number in it. "Zoom", "macro" and "G" are in many names.
    const known = n > 1 || (n === 1 && ((from === 0 && /^\p{L}{3,}$/u.test(name[0])) || /^(?=.*\d).{2,}$/.test(name[from])));
    if (known) best = Math.max(best, n);
  }
  return best;
}
const same = (typed: string, word: string | undefined) => word !== undefined && (typed === word || `${typed}mm` === word);

export function readFacts(query: string, photos: readonly FactPhoto[]): Facts {
  const typed = query.replace(/\b35 ?mm film\b/gi, 'film').replace(/(\d) mm\b/gi, '$1mm').split(/[\s,]+/).filter(Boolean);
  const words = typed.map(fold);
  const names = namesIn(photos);
  const month = (n: number): Test => (p) => p.medium !== 'film' && Number(p.captured?.slice(5, 7)) === n;

  function at(i: number): Found | null {
    const w = words[i];
    let best: Found | null = null;
    const matching: typeof names = [];
    for (const name of names) {
      const n = name.kind === 'chapter'
        ? (name.words.every((x, k) => x === words[i + k]) ? name.words.length : 0)
        : run(words, i, name.words);
      if (!n || (best && (n < best.words || (n === best.words && name.kind !== best.kind)))) continue;
      if (!best || n > best.words) { matching.length = 0; best = { kind: name.kind, words: n, test: () => false }; }
      matching.push(name);
    }
    if (best) return { ...best, test: (p) => matching.some((m) => m.test(p)) };
    if (w === 'film' || w === 'digital') return { kind: 'medium', words: 1, test: (p) => p.medium === w };
    for (const [genre, label] of Object.entries(GENRE_LABEL) as [Genre, string][]) {
      if (w === fold(label) || w === `${fold(label)}s`) return { kind: 'genre', words: 1, test: (p) => p.genre === genre };
    }
    if (isYear(w)) return { kind: 'year', words: 1, test: (p) => p.medium !== 'film' && Boolean(p.captured?.startsWith(w)) };
    const sure = UNSURE.has(w) ? 0 : MONTHS.indexOf(w) + 1;
    const maybe = UNSURE.get(w);
    if (sure) return { kind: 'month', words: 1, test: month(sure) };
    if (maybe && (isYear(words[i + 1]) || isYear(words[i - 1]) || ['in', 'from', 'during'].includes(words[i - 1]))) {
      return { kind: 'month', words: 1, test: month(maybe) };
    }
    return null;
  }

  const found: Found[] = [];
  const left: boolean[] = words.map(() => true);
  for (let i = 0; i < words.length;) {
    const fact = at(i);
    if (fact) {
      found.push(fact);
      left.fill(false, i, i + fact.words);
    }
    i += fact?.words ?? 1;
  }
  const small = (i: number) => JOINS.has(words[i]) || PHOTOS.has(words[i]);
  // "May" alone, or among nothing but facts, is the month.
  for (const [i, w] of words.entries()) {
    const n = w.length > 3 || w === 'may' ? UNSURE.get(w) : undefined;
    if (!n || !left[i] || words.some((_, k) => k !== i && left[k] && !small(k))) continue;
    found.push({ kind: 'month', words: 1, test: month(n) });
    left[i] = false;
  }
  if (!found.length) return { ids: null, rest: query.trim() };

  for (let i = words.length - 1; i >= 0; i--) if (left[i] && small(i) && left[i + 1] === false) left[i] = false;
  for (let i = 0; i < words.length; i++) if (left[i] && PHOTOS.has(words[i]) && left[i - 1] === false) left[i] = false;

  const kinds = [...new Set(found.map((f) => f.kind))];
  const ids = photos.filter((p) => kinds.every((kind) => found.some((f) => f.kind === kind && f.test(p)))).map((p) => p.id);
  return { ids, rest: typed.filter((_, i) => left[i]).join(' ') };
}
