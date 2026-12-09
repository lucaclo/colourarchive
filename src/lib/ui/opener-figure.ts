// A chapter opener's figure (#220, lib/opener-figures.ts): the subject of one photo,
// cut out, standing on the opener's foot in front of the chapter's name. Its place
// is worked out here from where the name's lines and letters actually fall and,
// once loaded, from the figure's own silhouette, so every letter still reads: no
// letter's ink more than a fifth behind it, the name's first letters clear, at most half the
// name and about a third of it, so it plainly stands in front. Where that can't be
// done at any size down to 55% of the opener, it stands beside the name instead.
// Nothing moves; Reduce Motion is the same page.
//
// On the Mac, the viewer's Chapter menu has "Opener figure" for the open photo:
// checked when it's the figure on its chapter's opener. Picking it there makes the
// figure (and keeps the pick); unchecking a picked one gives the opener back to
// the chapter's first photo with a clear subject.

import { setBusy } from './busy';

export interface Rect { left: number; top: number; width: number; height: number }

export interface FigureRoom {
  /** The opener's box (its padding box: the figure is placed in it). */
  opener: { width: number; height: number };
  /** The name's line boxes, in the opener's coordinates. */
  lines: Rect[];
  /** Each of its letters (spaces left out), in the same coordinates. */
  letters: Letter[];
  /** The figure's width over its height. */
  aspect: number;
  /** Kept clear at the opener's sides. */
  edge: number;
  /** The tallest the figure is drawn, as a share of the opener's height. */
  tall: number;
  /** The widest, as a share of the opener's width. */
  wide: number;
  /** Its alpha once loaded; until then its whole box stands in. */
  silhouette?: Silhouette;
}

export interface FigurePlace {
  left: number; width: number; height: number;
  /** Share of the whole name behind it, and of the most-hidden letter. */
  covered: number; letter: number;
  /** Beside the name, not in front of it: nowhere in front kept every letter. */
  beside: boolean;
  /** Not even room beside it: no figure. */
  hidden: boolean;
}

/**
 * A letter of the name: its box, and its ink as points `[x, y, weight, …]` in the
 * opener's coordinates (drawn from the font itself). Without ink, its box stands in.
 */
export type Letter = Rect & { ink?: ArrayLike<number> };

/** The figure's alpha on a coarse grid (`cols` × `rows`, 0–1 a cell). */
export interface Silhouette { cols: number; rows: number; alpha: ArrayLike<number> }

const overlap = (a: Rect, b: Rect): number => {
  const w = Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left);
  const h = Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top);
  return w > 0 && h > 0 ? w * h : 0;
};

/**
 * How much of some boxes (the name's lines, or one letter) a figure box covers,
 * 0–1: by its silhouette when known, else by its whole box (never less).
 */
export function coveredShare(boxes: readonly Rect[], fig: Rect, silhouette?: Silhouette): number {
  let area = 0;
  let hit = 0;
  for (const l of boxes) {
    area += l.width * l.height;
    const whole = overlap(l, fig);
    if (!silhouette || !whole) {
      hit += whole;
      continue;
    }
    const { cols, rows, alpha } = silhouette;
    const cw = fig.width / cols, ch = fig.height / rows;
    const c0 = Math.max(0, Math.floor((l.left - fig.left) / cw)), c1 = Math.min(cols - 1, Math.floor((l.left + l.width - fig.left) / cw));
    const r0 = Math.max(0, Math.floor((l.top - fig.top) / ch)), r1 = Math.min(rows - 1, Math.floor((l.top + l.height - fig.top) / ch));
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const a = alpha[r * cols + c];
        if (a > 0) hit += a * overlap(l, { left: fig.left + c * cw, top: fig.top + r * ch, width: cw, height: ch });
      }
    }
  }
  return area > 0 ? Math.min(1, hit / area) : 0;
}

/** How much of a letter's ink a figure box covers, 0–1 (by its box when the letter has no ink). */
export function inkShare(letter: Letter, fig: Rect, silhouette?: Silhouette): number {
  if (!overlap(letter, fig)) return 0;
  const ink = letter.ink;
  if (!ink || !ink.length) return coveredShare([letter], fig, silhouette);
  let total = 0;
  let hit = 0;
  for (let i = 0; i + 2 < ink.length; i += 3) {
    const x = ink[i], y = ink[i + 1], w = ink[i + 2];
    total += w;
    if (x < fig.left || y < fig.top || x >= fig.left + fig.width || y >= fig.top + fig.height) continue;
    if (!silhouette) {
      hit += w;
      continue;
    }
    const c = Math.min(silhouette.cols - 1, Math.floor(((x - fig.left) / fig.width) * silhouette.cols));
    const r = Math.min(silhouette.rows - 1, Math.floor(((y - fig.top) / fig.height) * silhouette.rows));
    hit += w * silhouette.alpha[r * silhouette.cols + c];
  }
  return total > 0 ? hit / total : 0;
}

/** At most this share of the name goes behind the figure. */
export const MAX_COVER = 0.5;
/** And about this much, so it plainly stands in front of the name. */
export const AIM_COVER = 0.3;
/** The opening share of the name's first line… */
export const LEAD = 0.4;
/** …of which no more than this goes behind it, so the name reads from its start. */
export const LEAD_COVER = 0.1;
/**
 * No letter's ink more than this behind it. Counted on the ink, not the letter's
 * box: in "Red" a third of the d's box was its ascender and half its ink, and with
 * it gone the d read as an a. A letter is named by one stroke (an ascender, a bowl,
 * a tail), about a quarter of its ink in this italic, so under a fifth can't take a
 * whole one. (The pixel count in tests/round19-opener-figures.e2e.ts allows 0.25
 * for the 48 × 48 grid's rounding.)
 */
export const LETTER_COVER = 0.2;
/** The smallest it's drawn in front of the name, as a share of the opener's height. */
export const FLOOR = 0.55;
/** Smaller than this beside the name is no figure at all. */
export const BESIDE_MIN = 0.2;

/**
 * Where the figure stands, on the opener's foot. As tall as the room allows (`tall`
 * of the opener, no wider than `wide` of it), then slid along the opener to where it
 * covers nearest a third of the name (in steps of 1%; between equals, the place
 * furthest right), never more than half, no letter more than `LETTER_COVER`, and the
 * name's first letters (`LEAD` of its first line) all but clear. Where nowhere will
 * do, it's drawn smaller, down to `FLOOR`; below that it stands beside the name on
 * the roomier side, touching, as large as fits there.
 */
export function placeFigure(room: FigureRoom): FigurePlace {
  const { opener, lines, letters, aspect, edge, tall, wide, silhouette } = room;
  const first = lines[0];
  const lead = first ? { ...first, width: first.width * LEAD } : null;
  const start = Math.min(opener.height * tall, (opener.width * wide) / aspect);
  const floor = Math.min(start, opener.height * FLOOR);
  for (let height = start; ; height = Math.max(floor, height * 0.92)) {
    const width = height * aspect;
    const top = opener.height - height;
    const hi = Math.max(edge, opener.width - edge - width);
    const step = Math.max(2, opener.width / 240);
    let best: FigurePlace | null = null;
    let score = Infinity;
    for (let left = edge; left <= hi + 0.01; left += step) {
      const box = { left, top, width, height };
      const covered = coveredShare(lines, box, silhouette);
      if (covered > MAX_COVER || (lead && coveredShare([lead], box, silhouette) > LEAD_COVER)) continue;
      let letter = 0;
      for (const l of letters) {
        letter = Math.max(letter, inkShare(l, box, silhouette));
        if (letter > LETTER_COVER) break;
      }
      if (letter > LETTER_COVER) continue;
      const s = Math.round(Math.abs(covered - AIM_COVER) / 0.01);
      if (s <= score) {
        score = s;
        best = { left, width, height, covered, letter, beside: false, hidden: false };
      }
    }
    if (best) return best;
    if (height <= floor) break;
  }
  // Beside the name: on whichever side has more room, as large as fits there.
  const nameLeft = Math.min(...lines.map((l) => l.left));
  const nameRight = Math.max(...lines.map((l) => l.left + l.width));
  const rightRoom = opener.width - edge - nameRight;
  const leftRoom = nameLeft - edge;
  const room1 = Math.max(rightRoom, leftRoom);
  const width = Math.min(start * aspect, Math.max(0, room1));
  const height = width / aspect;
  const left = rightRoom >= leftRoom ? nameRight : nameLeft - width;
  const hidden = height < opener.height * BESIDE_MIN;
  return { left, width, height, covered: 0, letter: 0, beside: true, hidden };
}

/** The name's line boxes in the opener's coordinates, as laid out (before any drift or entrance). */
function nameLines(title: HTMLElement): Rect[] {
  const range = document.createRange();
  range.selectNodeContents(title);
  const t = title.getBoundingClientRect();
  return [...range.getClientRects()]
    .filter((r) => r.width > 0 && r.height > 0)
    .map((r) => ({ left: title.offsetLeft + r.left - t.left, top: title.offsetTop + r.top - t.top, width: r.width, height: r.height }));
}

/** About this many ink points a letter: plenty against a 48 × 48 silhouette, and quick to slide. */
const INK_POINTS = 600;

/** A letter's ink, drawn in the title's own font into its box (italics overhang it), as points. */
function inkOf(ch: string, box: Rect, font: string): Float32Array | undefined {
  const pad = Math.ceil(box.height * 0.4);
  const w = Math.ceil(box.width + 2 * pad), h = Math.ceil(box.height);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return undefined;
  ctx.font = font;
  // The line box's top is the font's ascent above the baseline.
  ctx.fillText(ch, pad, ctx.measureText(ch).fontBoundingBoxAscent);
  const data = ctx.getImageData(0, 0, w, h).data;
  let count = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i]) count++;
  if (!count) return undefined;
  const stride = Math.max(1, Math.round(Math.sqrt(count / INK_POINTS)));
  const points: number[] = [];
  for (let y = 0; y < h; y += stride) {
    for (let x = 0; x < w; x += stride) {
      const a = data[(y * w + x) * 4 + 3];
      if (a) points.push(box.left - pad + x + 0.5, box.top + y + 0.5, a / 255);
    }
  }
  return Float32Array.from(points);
}

/** Each letter's box and ink, the same way (spaces left out). */
function nameLetters(title: HTMLElement): Letter[] {
  const range = document.createRange();
  const t = title.getBoundingClientRect();
  const out: Letter[] = [];
  const cs = getComputedStyle(title);
  const font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  const walker = document.createTreeWalker(title, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent ?? '';
    for (let i = 0; i < text.length; i++) {
      const end = i + ((text.codePointAt(i) ?? 0) > 0xffff ? 2 : 1);
      if (!/\s/.test(text.slice(i, end))) {
        range.setStart(node, i);
        range.setEnd(node, end);
        const r = range.getClientRects()[0];
        if (r && r.width > 0 && r.height > 0) {
          const box = { left: title.offsetLeft + r.left - t.left, top: title.offsetTop + r.top - t.top, width: r.width, height: r.height };
          out.push({ ...box, ink: inkOf(text.slice(i, end), box, font) });
        }
      }
      i = end - 1;
    }
  }
  return out;
}

const silhouettes = new WeakMap<HTMLImageElement, Silhouette | null>();
/** Fine enough that a cell is narrower than a letter at the phone's size. */
const GRID = 48;
/** The loaded figure's alpha on a 48 × 48 grid. Until it loads, none: placed again then. */
function silhouetteOf(img: HTMLImageElement): Silhouette | undefined {
  if (!img.complete || !img.naturalWidth) {
    if (!silhouettes.has(img)) {
      silhouettes.set(img, null);
      img.addEventListener('load', () => {
        silhouettes.delete(img);
        const gap = img.closest<HTMLElement>('.chapter-gap');
        if (gap) place(gap);
      }, { once: true });
    }
    return undefined;
  }
  const kept = silhouettes.get(img);
  if (kept) return kept;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = GRID;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return undefined;
    ctx.drawImage(img, 0, 0, GRID, GRID);
    const data = ctx.getImageData(0, 0, GRID, GRID).data;
    const alpha = new Float32Array(GRID * GRID);
    for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3] / 255;
    const made = { cols: GRID, rows: GRID, alpha };
    silhouettes.set(img, made);
    return made;
  } catch {
    return undefined; // a picture the canvas can't read: its box stands in
  }
}

function place(gap: HTMLElement) {
  const img = gap.querySelector<HTMLImageElement>(':scope > .chapter-figure');
  const title = gap.querySelector<HTMLElement>(':scope > .chapter-title');
  if (!img || !title || !gap.offsetWidth) return;
  const aspect = Number(img.getAttribute('width')) / Number(img.getAttribute('height'));
  const lines = nameLines(title);
  if (!(aspect > 0) || !lines.length) return;
  const phone = gap.offsetWidth < 820;
  const at = placeFigure({
    opener: { width: gap.clientWidth, height: gap.clientHeight },
    lines,
    letters: nameLetters(title),
    aspect,
    edge: parseFloat(getComputedStyle(gap).paddingRight) || 16,
    tall: phone ? 0.78 : 0.9,
    wide: phone ? 0.62 : 0.42,
    silhouette: silhouetteOf(img),
  });
  img.style.left = `${Math.round(at.left)}px`;
  img.style.width = `${Math.round(at.width)}px`;
  img.style.height = `${Math.round(at.height)}px`;
  img.style.right = 'auto';
  img.hidden = at.hidden;
  img.classList.add('placed');
  // What it covers (0–1): the whole name, the most-hidden letter; by its box until it loads.
  img.dataset.covered = `${at.covered.toFixed(3)}${img.complete && img.naturalWidth ? '' : ' box'}`;
  img.dataset.letter = at.letter.toFixed(3);
  img.toggleAttribute('data-beside', at.beside);
}


/** The opener's figure, put in or taken out after a pick. */
function showFigure(gap: HTMLElement, figure: { id: string; src: string; width: number; height: number; picked: boolean } | null) {
  gap.querySelector(':scope > .chapter-figure')?.remove();
  gap.classList.toggle('has-figure', Boolean(figure));
  if (!figure) {
    delete gap.dataset.figure;
    delete gap.dataset.figurePicked;
    return;
  }
  gap.dataset.figure = figure.id;
  if (figure.picked) gap.dataset.figurePicked = '';
  else delete gap.dataset.figurePicked;
  const img = document.createElement('img');
  img.className = 'chapter-figure';
  img.src = figure.src;
  img.width = figure.width;
  img.height = figure.height;
  img.alt = '';
  img.setAttribute('aria-hidden', 'true');
  img.decoding = 'async';
  gap.append(img);
  place(gap);
}

function startMenu() {
  const menu = document.getElementById('lb-chapters');
  const item = document.getElementById('lbc-figure');
  const photo = document.getElementById('lb-img');
  const status = document.getElementById('lbc-status');
  if (!menu || !item || !photo) return;
  const openFrame = () => {
    const id = photo.dataset.id;
    return id ? document.querySelector<HTMLElement>(`.collage:not(.album-collage) .frame[data-id="${CSS.escape(id)}"]`) : null;
  };
  const gapOf = (key: string | undefined) =>
    key ? document.querySelector<HTMLElement>(`.archive .chapter-gap[data-key="${CSS.escape(key)}"]`) : null;
  const paint = () => {
    const frame = openFrame();
    const gap = gapOf(frame?.dataset.key);
    // A moving photo's own cover does this job; it's never a figure.
    item.hidden = !frame || !gap || frame.dataset.loops !== undefined;
    item.setAttribute('aria-checked', String(Boolean(frame && gap && gap.dataset.figure === frame.dataset.id)));
  };
  new MutationObserver(() => { if (!menu.hidden) paint(); }).observe(menu, { attributeFilter: ['hidden'] });
  new MutationObserver(() => { if (!menu.hidden) paint(); }).observe(photo, { attributeFilter: ['data-id'] });
  item.addEventListener('click', async () => {
    const frame = openFrame();
    if (!frame || item.getAttribute('aria-busy') === 'true') return;
    const on = item.getAttribute('aria-checked') !== 'true';
    setBusy(item, true);
    if (status) status.textContent = '';
    try {
      const res = await fetch('/api/opener-figure', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: frame.dataset.id, on }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(typeof data.error === 'string' ? data.error : `HTTP ${res.status}`);
      const gap = gapOf(data.chapter) ?? gapOf(frame.dataset.key);
      if (gap) showFigure(gap, data.figure);
    } catch (err) {
      if (status) status.textContent = err instanceof Error && err.message ? err.message : 'Couldn’t save';
    } finally {
      setBusy(item, false);
      paint();
    }
  });
}

export function startOpenerFigures() {
  const all = () => document.querySelectorAll<HTMLElement>('.archive .chapter-gap.has-figure').forEach(place);
  all();
  void document.fonts?.ready.then(all);
  const resized = new ResizeObserver((entries) => entries.forEach((e) => place(e.target as HTMLElement)));
  for (const g of document.querySelectorAll<HTMLElement>('.archive .chapter-gap')) resized.observe(g);
  startMenu();
}
