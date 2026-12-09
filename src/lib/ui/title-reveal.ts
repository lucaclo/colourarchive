// A moving cover whose subject stands still reveals its title instead of hiding it
//: drawn in front, a still subject's outline only flickers, and letters went
// with it. Played once each time the cover appears (cover-photo.ts), in one of three
// ways (lib/cover-title.ts):
//
//   slide  the title slides out from behind the subject: the photo, cut to the subject
//          by its mask, is laid over the title (as a still cover's subject is,
//          cover-still.ts), and the title starts behind it, clipped at a line inside the
//          subject, feathered, so nothing shows on its far side, then glides away from it into place.
//   rise   each letter rises from behind its own baseline, one after another.
//   focus  the title starts large, soft and spaced out, and racks into focus.
//
// Each moves a copy of the title laid over the h1 (aria-hidden), never the h1 itself:
// the page around it doesn't move, and the h1 keeps its words for a screen reader.
// Rise places each letter where the h1 draws it (a Range per letter), so kerning
// and wrapping stay exact and nothing jumps when the copy goes. Once the title has
// landed, the kicker, the band and the album's buttons fade in, and the subject layer
// fades away: the loop plays on behind a plain title.
//
// The page draws `.cover[data-title-reveal]` when it knows the cover will reveal (index.astro),
// so the title never shows and then goes; CSS shows it anyway after 4 s if nothing
// here runs. Reduce Motion: none of it.

import { coverRect } from './cover-motion';
import { cssUrl } from './cover-still';

/** The title's own reveal, ms. */
export const REVEAL_MS = 1600;
/** The rest fading in once the title has landed, ms; the subject layer fades as long. */
export const REST_MS = 600;
/** The most to wait for the photo and the subject before starting anyway, ms. */
export const WAIT_MS = 1500;
/** Rise: each letter's own rise, ms; the rest of REVEAL_MS staggers them. */
export const RISE_MS = 900;
/** Slide: the clip's fade starts this far inside the subject's edge, px… */
export const INSET = 12;
/** …and is this wide, px: where the subject doesn't reach (a descender below a narrow
 *  tower), the title fades in there rather than showing a cut. */
export const FEATHER = 32;
/** Slide: a column of the subject must cover this share of the title's band. */
export const COVERS = 0.85;
/** Slide: and be at least this wide, px. */
export const MIN_RUN = 24;
const EASE = 'cubic-bezier(0.16, 1, 0.3, 1)'; // a long, soft landing

export interface SlidePlan {
  /** Where the clip's fade ends (nothing of the title past it), px from the cover's left. */
  clip: number;
  /** -1: the subject is right of it and the title slides left; 1: the other way. */
  dir: -1 | 1;
  /** Where the title starts, px of translateX. */
  from: number;
}

/**
 * Where the title slides out from: `alpha` is the subject mask's RGBA (mw × mh, the
 * whole frame, drawn with object-fit: cover in a bw × bh cover), `band` the title's
 * rows and `text` its columns, in cover px. The subject must cover the band, top to
 * bottom, over some run of columns (COVERS, MIN_RUN); of those, the one nearest the
 * title's centre. Null when there's none, or the title wouldn't move (rise instead).
 */
export function slidePlan(
  alpha: ArrayLike<number>, mw: number, mh: number, bw: number, bh: number,
  band: { y0: number; y1: number }, text: { x0: number; x1: number },
): SlidePlan | null {
  if (!(mw > 0 && mh > 0 && bw > 0 && bh > 0) || band.y1 <= band.y0) return null;
  const r = coverRect(mw, mh, bw, bh);
  const kx = r.sw / bw;
  const ky = r.sh / bh;
  const my0 = Math.max(0, Math.floor(r.sy + band.y0 * ky));
  const my1 = Math.min(mh - 1, Math.ceil(r.sy + band.y1 * ky));
  if (my1 < my0) return null;
  const covered = (x: number) => {
    const mx = Math.min(mw - 1, Math.max(0, Math.floor(r.sx + (x + 0.5) * kx)));
    let on = 0;
    for (let y = my0; y <= my1; y++) if (alpha[(y * mw + mx) * 4 + 3] > 127) on++;
    return on / (my1 - my0 + 1);
  };
  const runs: [number, number][] = [];
  let start = -1;
  for (let x = 0; x <= bw; x++) {
    const on = x < bw && covered(x) >= COVERS;
    if (on && start < 0) start = x;
    if (!on && start >= 0) {
      if (x - start >= MIN_RUN) runs.push([start, x]);
      start = -1;
    }
  }
  const c = (text.x0 + text.x1) / 2;
  let best: SlidePlan | null = null;
  let bestGap = Infinity;
  for (const [a, b] of runs) {
    // The subject's side of the title, and the edge of it nearest the title's centre.
    const right = a > c || (a <= c && b > c && c - a < b - c);
    const plan: SlidePlan = right
      ? { dir: -1, clip: a + INSET + FEATHER, from: a + INSET + FEATHER - text.x0 }
      : { dir: 1, clip: b - INSET - FEATHER, from: b - INSET - FEATHER - text.x1 };
    const gap = Math.abs((right ? a : b) - c);
    if (Math.sign(plan.from) !== -plan.dir || Math.abs(plan.from) < 16) continue;
    if (gap < bestGap) {
      best = plan;
      bestGap = gap;
    }
  }
  return best;
}

/** Rise: the stagger between letters, so the last lands at REVEAL_MS. */
export const riseStagger = (letters: number): number =>
  letters > 1 ? Math.min(70, (REVEAL_MS - RISE_MS) / (letters - 1)) : 0;

// --- On the page -------------------------------------------------------------------

/** The h1's words: its text node(s), leaving out title-swap's other wording. */
function wordNodes(h1: HTMLElement): Text[] {
  const out: Text[] = [];
  const walk = document.createTreeWalker(h1, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => ((n.parentElement?.closest('.title-alt, .title-reveal')) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  for (let n = walk.nextNode(); n; n = walk.nextNode()) out.push(n as Text);
  return out;
}

/** Each letter of the title where the h1 draws it, px from the h1's corner. */
function letterBoxes(h1: HTMLElement): { ch: string; x: number; y: number; w: number; h: number }[] {
  const at = h1.getBoundingClientRect();
  const range = document.createRange();
  const out: { ch: string; x: number; y: number; w: number; h: number }[] = [];
  for (const node of wordNodes(h1)) {
    const text = node.data;
    for (let i = 0; i < text.length; i++) {
      if (/\s/.test(text[i])) continue;
      // A surrogate pair is one letter.
      const end = text.codePointAt(i)! > 0xffff ? i + 2 : i + 1;
      range.setStart(node, i);
      range.setEnd(node, end);
      const r = range.getClientRects()[0];
      if (r && r.width) out.push({ ch: text.slice(i, end), x: r.left - at.left, y: r.top - at.top, w: r.width, h: r.height });
      i = end - 1;
    }
  }
  return out;
}

/** The title's drawn text, cover px: its columns and rows. */
function textExtent(h1: HTMLElement, cover: HTMLElement) {
  const range = document.createRange();
  range.selectNodeContents(h1);
  const c = cover.getBoundingClientRect();
  const rects = [...range.getClientRects()].filter((r) => r.width && !(r.width === 0 && r.height === 0));
  const list = rects.length ? rects : [h1.getBoundingClientRect()];
  return {
    x0: Math.min(...list.map((r) => r.left)) - c.left,
    x1: Math.max(...list.map((r) => r.right)) - c.left,
    y0: Math.min(...list.map((r) => r.top)) - c.top,
    y1: Math.max(...list.map((r) => r.bottom)) - c.top,
  };
}

async function maskPixels(png: string): Promise<{ data: Uint8ClampedArray; w: number; h: number } | null> {
  const img = new Image();
  img.src = png;
  await img.decode();
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const k = Math.min(1, 256 / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * k));
  canvas.height = Math.max(1, Math.round(h * k));
  const c = canvas.getContext('2d', { willReadFrequently: true });
  if (!c || !w || !h) return null;
  c.drawImage(img, 0, 0, canvas.width, canvas.height);
  return { data: c.getImageData(0, 0, canvas.width, canvas.height).data, w: canvas.width, h: canvas.height };
}

/** The photo cut to the subject, over the title (`.cover-still` styles, without the depth). */
function subjectLayer(frame: HTMLElement, png: string): HTMLElement {
  const layer = document.createElement('div');
  layer.className = 'cover-depth cover-still title-behind';
  layer.setAttribute('aria-hidden', 'true');
  const url = cssUrl(png);
  layer.style.setProperty('-webkit-mask-image', url);
  layer.style.setProperty('mask-image', url);
  const img = document.createElement('img');
  img.alt = '';
  img.decoding = 'async';
  const photo = document.querySelector<HTMLImageElement>('#cover-photo img.photo');
  if (photo?.sizes) img.sizes = photo.sizes;
  img.srcset = frame.dataset.set ?? '';
  img.src = frame.dataset.full ?? '';
  layer.append(img);
  return layer;
}

/** The copy of the title laid over the h1, the same width and wrapping. */
function copyOf(h1: HTMLElement): HTMLElement {
  const copy = document.createElement('span');
  copy.className = 'title-reveal';
  copy.setAttribute('aria-hidden', 'true');
  copy.textContent = wordNodes(h1).map((n) => n.data).join('');
  return copy;
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Hide the title and the rest now, before anything else is drawn: the reveal is coming. */
export function holdTitle(cover: HTMLElement) {
  cover.dataset.titleReveal = '';
}

/** Show it all again, now, with nothing played. */
export function releaseTitle(cover: HTMLElement) {
  delete cover.dataset.titleReveal;
  cover.classList.remove('revealing', 'reveal-rest');
}

export interface RevealOptions {
  style: 'slide' | 'rise' | 'focus';
  /** Slide: the subject's mask; without one (or no plan from it), rise. */
  behind?: string | null;
  /** The cover's frame, for the photo the subject layer is cut from. */
  frame: HTMLElement;
  /** Resolves once the photo behind is showing; started regardless after WAIT_MS. */
  ready?: Promise<unknown>;
}

/**
 * Play the title's reveal on `cover`. The returned function ends it at once, the
 * title shown. Under Reduce Motion: shown, nothing played.
 */
export function playReveal(cover: HTMLElement, opts: RevealOptions): () => void {
  const h1 = cover.querySelector<HTMLElement>('h1');
  if (!h1 || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    releaseTitle(cover);
    return () => {};
  }
  holdTitle(cover);
  cover.classList.add('revealing');
  cover.classList.remove('reveal-rest');

  let stopped = false;
  const animations: Animation[] = [];
  const timers: number[] = [];
  let copy: HTMLElement | null = null;
  let windowEl: HTMLElement | null = null;
  let layer: HTMLElement | null = null;
  const later = (ms: number, fn: () => void) => { timers.push(window.setTimeout(fn, ms)); };

  const clean = () => {
    for (const a of animations) a.cancel();
    for (const t of timers) clearTimeout(t);
    copy?.remove();
    windowEl?.remove();
    copy = windowEl = null;
  };
  const dropLayer = (fade: boolean) => {
    const l = layer;
    layer = null;
    if (!l) return;
    const gone = () => {
      l.remove();
      if (!cover.querySelector('.cover-depth:not(.title-behind)')) cover.classList.remove('has-depth');
    };
    if (!fade) return gone();
    l.classList.remove('on');
    setTimeout(gone, REST_MS + 50);
  };
  const stop = () => {
    if (stopped) return;
    stopped = true;
    clean();
    dropLayer(false);
    releaseTitle(cover);
  };

  void (async () => {
    // The subject first, for slide: its plan, and the photo cut to it, decoded.
    let plan: SlidePlan | null = null;
    let style = opts.style;
    const prepared = (async () => {
      if (style !== 'slide' || !opts.behind) return;
      const mask = await maskPixels(opts.behind).catch(() => null);
      if (!mask || stopped) return;
      const ext = textExtent(h1, cover);
      plan = slidePlan(mask.data, mask.w, mask.h, cover.clientWidth, cover.clientHeight, ext, ext);
      if (!plan) return;
      layer = subjectLayer(opts.frame, opts.behind);
      cover.append(layer);
      await layer.querySelector('img')!.decode().catch(() => {});
    })();
    await Promise.race([Promise.all([prepared, opts.ready ?? Promise.resolve()]), wait(WAIT_MS)]);
    if (stopped) return;
    if (style === 'slide' && !plan) {
      style = 'rise';
      dropLayer(false);
    }

    let length = REVEAL_MS;
    if (style === 'slide' && plan) {
      const p: SlidePlan = plan;
      cover.classList.add('has-depth');
      layer!.classList.add('on');
      // A window as wide as the cover, clipped at the line; the copy moves inside it.
      const c = cover.getBoundingClientRect();
      const at = h1.getBoundingClientRect();
      windowEl = document.createElement('span');
      windowEl.className = 'title-window';
      windowEl.setAttribute('aria-hidden', 'true');
      windowEl.style.left = `${c.left - at.left}px`;
      windowEl.style.width = `${c.width}px`;
      // A soft edge: the title shows fully up to FEATHER px short of the clip, none past it.
      const fade = p.dir < 0
        ? `linear-gradient(to right, #000 ${p.clip - FEATHER}px, transparent ${p.clip}px)`
        : `linear-gradient(to right, transparent ${p.clip}px, #000 ${p.clip + FEATHER}px)`;
      windowEl.style.setProperty('-webkit-mask-image', fade);
      windowEl.style.setProperty('mask-image', fade);
      copy = copyOf(h1);
      copy.style.left = `${at.left - c.left}px`;
      copy.style.width = `${at.width}px`;
      windowEl.append(copy);
      h1.append(windowEl);
      animations.push(copy.animate(
        [{ transform: `translateX(${p.from}px)` }, { transform: 'none' }],
        { duration: REVEAL_MS, easing: EASE, fill: 'both' },
      ));
    } else if (style === 'rise') {
      const boxes = letterBoxes(h1);
      copy = document.createElement('span');
      copy.className = 'title-reveal title-letters';
      copy.setAttribute('aria-hidden', 'true');
      const step = riseStagger(boxes.length);
      boxes.forEach((b, i) => {
        const cell = document.createElement('span');
        cell.className = 'tr-cell';
        cell.style.cssText = `left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px;line-height:${b.h}px`;
        const glyph = document.createElement('span');
        glyph.className = 'tr-glyph';
        glyph.textContent = b.ch;
        cell.append(glyph);
        copy!.append(cell);
        animations.push(glyph.animate(
          [{ transform: 'translateY(105%)', opacity: 0 }, { transform: 'none', opacity: 1, offset: 0.6 }, { transform: 'none', opacity: 1 }],
          { duration: RISE_MS, delay: i * step, easing: EASE, fill: 'both' },
        ));
      });
      length = RISE_MS + Math.max(0, boxes.length - 1) * step;
      h1.append(copy);
    } else {
      copy = copyOf(h1);
      // One line: it can open its spacing without wrapping. More: only scale and blur.
      const lines = new Set(letterBoxes(h1).map((b) => Math.round(b.y))).size;
      const spacing = getComputedStyle(h1).letterSpacing;
      const wide = lines <= 1;
      if (wide) copy.classList.add('one-line');
      h1.append(copy);
      animations.push(copy.animate(
        [
          { opacity: 0, filter: 'blur(18px)', transform: 'scale(1.14)', ...(wide ? { letterSpacing: '0.32em' } : {}) },
          { opacity: 1, offset: 0.45 },
          { opacity: 1, filter: 'blur(0px)', transform: 'none', ...(wide ? { letterSpacing: spacing === 'normal' ? '0px' : spacing } : {}) },
        ],
        { duration: REVEAL_MS, easing: EASE, fill: 'both' },
      ));
    }

    // Landed: the real title back under the copy, the rest in, the subject away.
    later(length, () => {
      if (stopped) return;
      delete cover.dataset.titleReveal;
      cover.classList.add('reveal-rest');
      dropLayer(true);
      requestAnimationFrame(() => {
        if (stopped) return;
        clean();
        later(REST_MS, () => { if (!stopped) cover.classList.remove('revealing', 'reveal-rest'); });
      });
    });
  })();
  return stop;
}
