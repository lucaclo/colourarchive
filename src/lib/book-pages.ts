/**
 * The book as pages and spreads, the way a printer sees it.
 *
 * `book.ts` decides which photographs are in and in what order. This decides
 * how they land on paper: a chapter opener, then each photograph on its own
 * page (with a border, or full bleed), or two of them sharing a page, with a
 * blank page wherever you ask for one. Page 1 is a right-hand page, as in
 * every printed book, so spreads run [–, 1], [2, 3], [4, 5]…
 *
 * Pure, no DOM and no files: the spread view on /book and the PDF built by
 * /api/book/pdf both call it, so the preview is the print.
 */

export type Treatment = 'border' | 'bleed' | 'pair';
export const TREATMENTS: readonly Treatment[] = ['border', 'bleed', 'pair'];

export type TrimId = 'blurb-land' | 'blurb-port' | 'blurb-sq-s' | 'blurb-sq-l' | 'a4-port' | 'a4-land' | 'a5-port';

export interface Trim {
  label: string;
  widthMM: number;
  heightMM: number;
  bleedMM: number;
  /** Which edges of an inside page bleed. Blurb bleeds only the top, bottom and
   *  outside edge (the gutter has none); everyone else all four. Default 'all'. */
  bleedEdges?: 'all' | 'outside';
  /** A hardcover ImageWrap cover's board (one side), millimetres, and its wrap
   *  bleed on every edge; without it the cover is two pages and a spine. */
  cover?: { panelW: number; panelH: number; bleedMM: number };
  /** Page-count limits a print service enforces, when it is one. */
  minPages?: number;
  maxPages?: number;
  service?: string;
}

const INCH = 25.4;
const PT = INCH / 72;
/** Blurb's page bleed: an eighth of an inch (9 pt) on the top, bottom and outside edge. */
const BLURB_BLEED = INCH / 8;
/** Blurb's ImageWrap cover wraps 22 pt round every edge of the board. */
const BLURB_WRAP = 22 * PT;

/*
 * Blurb's own numbers, from its PDF-to-Book calculator
 * (https://www.blurb.com/make/pdf_to_book/booksize_calculator), read
 * 2026-11-23 in points for Hardcover ImageWrap on Standard paper. The trimmed
 * page is not always the size in the name: "10 × 8 in" trims to 9.5 × 8 in,
 * "7 × 7 in" to 6.75 × 6.625 in, "12 × 12 in" to 11.75 in square (#169).
 * The cover board is the cover's trimmed width less the spine, halved.
 */
const blurb = (label: string, pageW: number, pageH: number, panelW: number, panelH: number): Trim => ({
  label, widthMM: pageW * PT, heightMM: pageH * PT, bleedMM: BLURB_BLEED, bleedEdges: 'outside',
  cover: { panelW: panelW * PT, panelH: panelH * PT, bleedMM: BLURB_WRAP },
  minPages: 20, maxPages: 240, service: 'Blurb',
});

export const TRIMS: Record<TrimId, Trim> = {
  'blurb-land': blurb('Blurb landscape 10 × 8 in', 684, 576, 703, 604),
  'blurb-port': blurb('Blurb portrait 8 × 10 in', 576, 720, 594, 747),
  'blurb-sq-s': blurb('Blurb square 7 × 7 in', 486, 477, 503, 505),
  'blurb-sq-l': blurb('Blurb square 12 × 12 in', 846, 846, 858, 874),
  'a4-port': { label: 'A4 portrait', widthMM: 210, heightMM: 297, bleedMM: 3 },
  'a4-land': { label: 'A4 landscape', widthMM: 297, heightMM: 210, bleedMM: 3 },
  'a5-port': { label: 'A5 portrait', widthMM: 148, heightMM: 210, bleedMM: 3 },
};
export const DEFAULT_TRIM: TrimId = 'blurb-land';
// Own keys only: `in` also finds 'toString' and 'constructor' on the prototype.
export const isTrimId = (v: unknown): v is TrimId => typeof v === 'string' && Object.hasOwn(TRIMS, v);
export const isTreatment = (v: unknown): v is Treatment => typeof v === 'string' && (TREATMENTS as readonly string[]).includes(v);

export interface PagePhoto {
  id: string;
  width: number;
  height: number;
}

export interface PageChapter {
  key: string;
  name: string;
  /** CSS colour for the opener. */
  colour: string;
  photos: PagePhoto[];
}

export type Page =
  | { kind: 'opener'; chapterKey: string; name: string; colour: string; index: number }
  | { kind: 'photo'; chapterKey: string; photos: PagePhoto[]; treatment: 'border' | 'bleed' | 'two-up'; note?: string }
  | { kind: 'blank'; reason: 'asked' | 'even' }
  /** The last page: what the book was made with (colophon.ts). */
  | { kind: 'colophon' };

export interface Layout {
  treatment?: Record<string, Treatment>;
  blankBefore?: readonly string[];
}

export function paginate(chapters: readonly PageChapter[], layout: Layout = {}): Page[] {
  const pages: Page[] = [];
  const blanks = new Set(layout.blankBefore ?? []);
  chapters.forEach((ch, index) => {
    pages.push({ kind: 'opener', chapterKey: ch.key, name: ch.name, colour: ch.colour, index });
    for (let i = 0; i < ch.photos.length; i++) {
      const p = ch.photos[i];
      if (blanks.has(p.id)) pages.push({ kind: 'blank', reason: 'asked' });
      const t = layout.treatment?.[p.id] ?? 'border';
      if (t === 'pair') {
        const next = ch.photos[i + 1];
        if (next) {
          pages.push({ kind: 'photo', chapterKey: ch.key, photos: [p, next], treatment: 'two-up' });
          i++;
          continue;
        }
        pages.push({ kind: 'photo', chapterKey: ch.key, photos: [p], treatment: 'border', note: 'Last in its chapter, so nothing to pair with' });
        continue;
      }
      pages.push({ kind: 'photo', chapterKey: ch.key, photos: [p], treatment: t });
    }
  });
  return pages;
}

/** Close the book with its colophon. */
export function withColophon(pages: Page[]): Page[] {
  return pages.length ? [...pages, { kind: 'colophon' }] : pages;
}

/**
 * The spine's width, roughly: about 0.06 mm a page on standard photobook
 * paper, plus the cover's own boards. Every service publishes its own table
 * and the number to use is theirs, so this only fills the field in.
 */
export function estimateSpineMM(pages: number, hardcover = true): number {
  return Math.round((pages * 0.06 + (hardcover ? 6 : 1)) * 10) / 10;
}

/** Blurb's ImageWrap spine on Standard paper, in points, by page count: the
 *  width holds up to and including `upTo` pages. Same for every trim. Read from
 *  Blurb's calculator on 2026-11-23 (no answer for 294 or 296 pages; every
 *  Blurb trim here stops at 240). */
export const BLURB_SPINE_PT: readonly { upTo: number; pt: number }[] = [
  { upTo: 72, pt: 33 },
  { upTo: 146, pt: 41 },
  { upTo: 220, pt: 54 },
  { upTo: 292, pt: 66 },
  { upTo: 368, pt: 79 },
  { upTo: 440, pt: 89 },
];

/** The spine for a trim, millimetres: Blurb's own table for a Blurb trim
 *  (exact, so the cover lands on Blurb's size), else the estimate. */
export function spineMMFor(trim: Trim, pages: number): number {
  if (trim.service !== 'Blurb') return estimateSpineMM(pages);
  const band = BLURB_SPINE_PT.find((b) => pages <= b.upTo) ?? BLURB_SPINE_PT[BLURB_SPINE_PT.length - 1];
  return band.pt * PT;
}

/** The spine to print: what was typed, unless it is just the suggested width
 *  rounded for the field, in which case the exact width. */
export function chosenSpineMM(trim: Trim, pages: number, typed?: number): number {
  const suggested = spineMMFor(trim, pages);
  if (!typed || !(typed > 0 && typed < 120)) return suggested;
  return Math.abs(typed - Math.round(suggested * 10) / 10) < 0.05 ? suggested : typed;
}

/** The cover spread, back board, spine and front board, in millimetres: a
 *  Blurb trim's ImageWrap board and wrap, else two pages and the page bleed. */
export function coverLayout(trim: Trim, pages: number, opts: { bleed: boolean; spineMM?: number }) {
  const spineMM = chosenSpineMM(trim, pages, opts.spineMM);
  const panelW = trim.cover?.panelW ?? trim.widthMM;
  const panelH = trim.cover?.panelH ?? trim.heightMM;
  const bleedMM = opts.bleed ? (trim.cover?.bleedMM ?? trim.bleedMM) : 0;
  return { panelW, panelH, spineMM, bleedMM, widthMM: panelW * 2 + spineMM, heightMM: panelH };
}

/** Pad to an even count, which every bound book needs. */
export function padToEven(pages: Page[]): Page[] {
  return pages.length % 2 ? [...pages, { kind: 'blank', reason: 'even' }] : pages;
}

/** Page 1 is a right-hand page: [null, 1], [2, 3], … with the last left page alone if odd. */
export function spreads<T>(pages: readonly T[]): [T | null, T | null][] {
  const out: [T | null, T | null][] = [[null, pages[0] ?? null]];
  for (let i = 1; i < pages.length; i += 2) out.push([pages[i], pages[i + 1] ?? null]);
  return pages.length ? out : [];
}

export interface PageCheck {
  pages: number;
  ok: boolean;
  /** One short line for the page header. */
  message: string;
}

export function checkPages(count: number, trim: Trim): PageCheck {
  if (trim.minPages && count < trim.minPages) {
    return { pages: count, ok: false, message: `${count} pages · ${trim.service} needs at least ${trim.minPages}` };
  }
  if (trim.maxPages && count > trim.maxPages) {
    return { pages: count, ok: false, message: `${count} pages · ${trim.service} takes at most ${trim.maxPages}` };
  }
  return { pages: count, ok: true, message: trim.service ? `${count} pages · fits ${trim.service}` : `${count} pages` };
}

/** Which side of the spread a page sits on. */
export type Side = 'left' | 'right';
/** Page n (counting from 1) of a bound book: page 1 is a right-hand page, as Blurb's own guide says. */
export const sideOf = (pageNumber: number): Side => (pageNumber % 2 === 1 ? 'right' : 'left');

/** Bleed on each edge of one inside page, millimetres (#169). With no side
 *  given, or for a trim that bleeds all round, every edge gets the full bleed. */
export function bleedEdges(trim: Trim, side?: Side): { top: number; bottom: number; left: number; right: number } {
  const b = trim.bleedMM;
  if (trim.bleedEdges !== 'outside' || !side) return { top: b, bottom: b, left: b, right: b };
  return { top: b, bottom: b, left: side === 'left' ? b : 0, right: side === 'right' ? b : 0 };
}

/** A rectangle in millimetres from the trimmed page's top-left corner. Bleed lies outside 0…width. */
export interface Rect { x: number; y: number; w: number; h: number }

export interface Placement {
  id: string;
  /** Where the image is drawn. For a full-bleed page it is larger than the clip. */
  box: Rect;
  /** What is visible of it. */
  clip: Rect;
}

/** Margin around bordered photos, as a fraction of the page's shorter side. */
export const MARGIN = 0.09;
/** Gap between two photos on one page, as a fraction of the shorter side. */
export const GUTTER = 0.035;

function fit(ar: number, area: Rect): Rect {
  const w = Math.min(area.w, area.h * ar);
  const h = w / ar;
  return { x: area.x + (area.w - w) / 2, y: area.y + (area.h - h) / 2, w, h };
}

/** Where each photograph sits on a photo page. */
export function placements(page: Extract<Page, { kind: 'photo' }>, trim: Trim, side?: Side): Placement[] {
  const W = trim.widthMM, H = trim.heightMM;
  const m = Math.min(W, H) * MARGIN;
  const inner: Rect = { x: m, y: m, w: W - 2 * m, h: H - 2 * m };
  const ar = (p: PagePhoto) => (p.width > 0 && p.height > 0 ? p.width / p.height : 1.5);

  if (page.treatment === 'bleed') {
    const p = page.photos[0];
    // Out to the bleed on the edges that have one; at the gutter, the page's own edge.
    const e = bleedEdges(trim, side);
    const clip: Rect = { x: 0 - e.left, y: 0 - e.top, w: W + e.left + e.right, h: H + e.top + e.bottom };
    // Cover the bleed box, centred, cropping the long side.
    const a = ar(p);
    const w = Math.max(clip.w, clip.h * a);
    const h = w / a;
    return [{ id: p.id, box: { x: clip.x + (clip.w - w) / 2, y: clip.y + (clip.h - h) / 2, w, h }, clip }];
  }

  if (page.treatment === 'two-up') {
    const g = Math.min(W, H) * GUTTER;
    const [a, b] = page.photos;
    // Side by side or stacked, whichever gives the photographs more area.
    const side = (): Rect[] => {
      const half = (inner.w - g) / 2;
      return [{ ...inner, w: half }, { ...inner, x: inner.x + half + g, w: half }];
    };
    const stack = (): Rect[] => {
      const half = (inner.h - g) / 2;
      return [{ ...inner, h: half }, { ...inner, y: inner.y + half + g, h: half }];
    };
    const area = (cells: Rect[]) => cells.reduce((s, c, i) => { const f = fit(ar([a, b][i]), c); return s + f.w * f.h; }, 0);
    const cells = area(side()) >= area(stack()) ? side() : stack();
    return [a, b].map((p, i) => { const r = fit(ar(p), cells[i]); return { id: p.id, box: r, clip: r }; });
  }

  const p = page.photos[0];
  const r = fit(ar(p), inner);
  return [{ id: p.id, box: r, clip: r }];
}

// --- Notes under the plates (issue #117) -----------------------------------

/** A photo's note, set in the paper under its plate. Millimetres from the
 *  trimmed page's top-left; `y` is the first line's baseline. */
export interface CaptionPlacement {
  id: string;
  x: number;
  y: number;
  w: number;
  size: number;
  lead: number;
  lines: string[];
}

/** Caption type size, as a fraction of the page's shorter side (8 pt on Blurb's landscape). */
export const CAPTION_SIZE = 0.014;
const CAPTION_MAX_LINES = 3;
/** The serif italic's average advance, in ems: enough to wrap without measuring glyphs. */
export const CAPTION_CHAR_EM = 0.48;

/** Break a note into lines that fit `widthMM`; past `maxLines`, the last line ends in an ellipsis. */
export function wrapCaption(text: string, widthMM: number, sizeMM: number, maxLines: number): string[] {
  const perLine = Math.max(8, Math.floor(widthMM / (sizeMM * CAPTION_CHAR_EM)));
  const words = text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const w = word.length > perLine ? `${word.slice(0, perLine - 1)}…` : word;
    const next = line ? `${line} ${w}` : w;
    if (next.length <= perLine) { line = next; continue; }
    lines.push(line);
    line = w;
  }
  if (line) lines.push(line);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, Math.max(0, maxLines));
  if (!kept.length) return kept;
  const last = kept[kept.length - 1];
  kept[kept.length - 1] = last.length + 1 > perLine ? `${last.slice(0, perLine - 1).trimEnd()}…` : `${last}…`;
  return kept;
}

/**
 * Where each photo's note goes on a photo page: left-aligned under its plate,
 * as many lines as the paper below allows (at most three). The top photo of
 * a stacked pair has the other photo beneath it, so its note goes above it
 * instead, in the top margin. A full-bleed page has no paper to set one on.
 */
export function captionPlacements(
  page: Extract<Page, { kind: 'photo' }>,
  trim: Trim,
  notes: Readonly<Record<string, string>>,
): CaptionPlacement[] {
  if (page.treatment === 'bleed') return [];
  const short = Math.min(trim.widthMM, trim.heightMM);
  const size = short * CAPTION_SIZE;
  const lead = size * 1.45;
  const gap = size * 1.2;
  const descent = size * 0.25;
  const ascent = size * 0.8;
  const edge = short * MARGIN * 0.35; // paper kept clear at the page's own edge
  const plates = placements(page, trim);
  const overlapsAcross = (a: Placement, b: Placement) => a.box.x < b.box.x + b.box.w && a.box.x + a.box.w > b.box.x;
  const out: CaptionPlacement[] = [];
  for (const pl of plates) {
    const text = notes[pl.id]?.trim();
    if (!text) continue;
    const top = pl.box.y;
    const bottom = pl.box.y + pl.box.h;
    const others = plates.filter((o) => o !== pl && overlapsAcross(o, pl));
    // Below: down to the next plate (a gap clear of it) or the page's edge.
    const under = others.filter((o) => o.box.y >= bottom - 0.01).map((o) => o.box.y - gap);
    const belowLimit = under.length ? Math.min(...under) : trim.heightMM - edge;
    const belowFirst = bottom + gap + ascent;
    const belowRoom = Math.floor((belowLimit - belowFirst - descent) / lead) + 1;
    // Above: up to the plate over it, or the page's edge.
    const over = others.filter((o) => o.box.y + o.box.h <= top + 0.01).map((o) => o.box.y + o.box.h + gap);
    const aboveLimit = over.length ? Math.max(...over) : edge;
    const aboveLast = top - gap - descent;
    const aboveRoom = Math.floor((aboveLast - ascent - aboveLimit) / lead) + 1;

    const useAbove = belowRoom < 1 && aboveRoom >= 1;
    const lines = wrapCaption(text, pl.box.w, size, Math.min(CAPTION_MAX_LINES, useAbove ? aboveRoom : belowRoom));
    if (!lines.length) continue;
    const first = useAbove ? aboveLast - (lines.length - 1) * lead : belowFirst;
    out.push({ id: pl.id, x: pl.box.x, y: first, w: pl.box.w, size, lead, lines });
  }
  return out;
}

// --- Print check (issue #140) ---------------------------------------------

/** Below this a photograph starts to print soft. 300 is the target; 240 is
 *  where photobook services start warning. */
export const PRINT_PPI = 240;

/** Pixels per inch a photo prints at in a box (cover-fit: the tighter side). */
export function ppiOf(photo: PagePhoto, box: Rect): number {
  if (!(photo.width > 0 && photo.height > 0 && box.w > 0 && box.h > 0)) return Infinity;
  return Math.min(photo.width / (box.w / 25.4), photo.height / (box.h / 25.4));
}

export type PrintTreatment = 'border' | 'bleed' | 'two-up';

export interface PrintFlag {
  /** Index into the pages it was checked against. */
  page: number;
  id: string;
  ppi: number;
  treatment: PrintTreatment;
  /** The first other treatment that clears the threshold, if one does. */
  fix?: { treatment: Treatment; ppi: number };
}

const ppiAs = (p: PagePhoto, treatment: PrintTreatment, trim: Trim): number => {
  // As a pair the partner is unknown; one of the same shape stands in for it.
  const photos = treatment === 'two-up' ? [p, p] : [p];
  return Math.round(ppiOf(p, placements({ kind: 'photo', chapterKey: '', photos, treatment }, trim)[0].box));
};

/** Every photo on these pages that prints under `threshold` ppi. */
export function printCheck(pages: readonly Page[], trim: Trim, threshold = PRINT_PPI): PrintFlag[] {
  const flags: PrintFlag[] = [];
  pages.forEach((page, index) => {
    if (page.kind !== 'photo') return;
    for (const pl of placements(page, trim)) {
      const photo = page.photos.find((p) => p.id === pl.id)!;
      const ppi = Math.round(ppiOf(photo, pl.box));
      if (ppi >= threshold) continue;
      const tries: [Treatment, PrintTreatment][] =
        page.treatment === 'bleed' ? [['border', 'border'], ['pair', 'two-up']] : page.treatment === 'border' ? [['pair', 'two-up']] : [];
      let fix: PrintFlag['fix'];
      for (const [t, as] of tries) {
        const better = ppiAs(photo, as, trim);
        if (better >= threshold) { fix = { treatment: t, ppi: better }; break; }
      }
      flags.push({ page: index, id: photo.id, ppi, treatment: page.treatment, ...(fix ? { fix } : {}) });
    }
  });
  return flags;
}

const AS: Record<PrintTreatment | Treatment, string> = { bleed: 'full-bleed', border: 'with a border', 'two-up': 'as a pair', pair: 'as a pair' };

/** "Prints at 190 ppi full-bleed; as a pair it's 300." */
export function printFlagMessage(flag: PrintFlag): string {
  const now = `Prints at ${flag.ppi} ppi ${AS[flag.treatment]}`;
  return flag.fix ? `${now}; ${AS[flag.fix.treatment]} it’s ${flag.fix.ppi}.` : `${now}, which may print soft whatever its layout.`;
}
