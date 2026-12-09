// A moving cover's subject passing in front of the title (cover-motion.ts): while it
// hides the title, the title turns into the kicker's words (the photo count), and back
// on the next pass. A change nobody sees happen (#212).
//
// Measured as it plays, not when the cover is made: where the title falls in the video
// depends on the screen and the crop. About every 4th frame, the subject's half of the
// frame is drawn small and the title's box looked up in it; the title is hidden when
// the subject covers 90% of that box. Both wordings sit in the h1, the other laid over
// the title and made small enough to fit its box (so the h1 keeps its size and nothing
// else is covered), and only the title is in its accessible name.
// On covers where the subject never hides the title, nothing in the h1 changes.

export interface Box { x0: number; y0: number; x1: number; y1: number }

/** Hidden: the subject covers this share of the title's box. */
export const HIDDEN = 0.9;
/** A pass ends once the title is this much in view again, so jitter around HIDDEN doesn't swap twice. */
export const SHOWN = 0.6;
/** The subject's half of the frame, drawn this many pixels wide to measure. */
export const MASK_WIDTH = 96;

/**
 * A box in the cover (CSS px from its corner, cover bw × bh) in the video's own
 * pixels, given `r`, what object-fit: cover shows of the video (coverRect).
 */
export function toVideo(b: Box, r: { sx: number; sy: number; sw: number; sh: number }, bw: number, bh: number): Box {
  const kx = r.sw / bw;
  const ky = r.sh / bh;
  return { x0: r.sx + b.x0 * kx, y0: r.sy + b.y0 * ky, x1: r.sx + b.x1 * kx, y1: r.sy + b.y1 * ky };
}

/** The subject layer's own edge (FRAG in cover-motion.ts): how much of a mask value shows. */
const shows = (v: number) => {
  const t = Math.min(1, Math.max(0, (v / 255 - 0.08) / 0.84));
  return t * t * (3 - 2 * t);
};

/**
 * The share, 0–1, of box `b` (in the mask's pixels, fractional) the subject covers.
 * `data` is RGBA, the mask in red; pixels on the box's edge count by the part inside,
 * and any part of the box off the mask counts as uncovered.
 */
export function coveredShare(data: ArrayLike<number>, width: number, height: number, b: Box): number {
  const area = (b.x1 - b.x0) * (b.y1 - b.y0);
  if (!(area > 0)) return 0;
  const x0 = Math.max(0, b.x0), x1 = Math.min(width, b.x1);
  const y0 = Math.max(0, b.y0), y1 = Math.min(height, b.y1);
  let sum = 0;
  for (let y = Math.floor(y0); y < y1; y++) {
    const fy = Math.min(y + 1, y1) - Math.max(y, y0);
    if (fy <= 0) continue;
    for (let x = Math.floor(x0); x < x1; x++) {
      const fx = Math.min(x + 1, x1) - Math.max(x, x0);
      if (fx > 0) sum += fx * fy * shows(data[(y * width + x) * 4]);
    }
  }
  return sum / area;
}

export interface SwapState {
  /** The title is hidden now (a pass is on). */
  hidden: boolean;
  /** The other words show. */
  alt: boolean;
}

/** Starts as if hidden: a pass counts only once the title has been seen. */
export const START: SwapState = { hidden: true, alt: false };

/** The words change on the way into a pass, and only then. */
/** The kicker's first part, the photo count ("119 photographs · 8 chapters" → "119 photographs"):
 *  about the title's width, so it stays near title size and doesn't repeat the line above whole. */
export const countWords = (kicker: string): string => kicker.split('·')[0].trim();

export function nextSwap(s: SwapState, share: number): SwapState {
  if (!s.hidden && share >= HIDDEN) return { hidden: true, alt: !s.alt };
  if (s.hidden && share < SHOWN) return { hidden: false, alt: s.alt };
  return s;
}

const union = (a: Box | null, r: DOMRect): Box | null =>
  r.width <= 0 || r.height <= 0
    ? a
    : a
      ? { x0: Math.min(a.x0, r.left), y0: Math.min(a.y0, r.top), x1: Math.max(a.x1, r.right), y1: Math.max(a.y1, r.bottom) }
      : { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom };

function textBox(nodes: Node[]): Box | null {
  const range = document.createRange();
  let b: Box | null = null;
  for (const n of nodes) {
    range.selectNodeContents(n);
    b = union(b, range.getBoundingClientRect());
  }
  return b;
}

/**
 * The swap for one moving cover. `check(drawMask)` measures and swaps; call it in the
 * same frame callback that draws the subject, so a swap is painted with the frame it
 * was measured on. `stop()` puts the title back as it was.
 */
export function titleSwap(cover: HTMLElement) {
  const h1 = cover.querySelector<HTMLElement>('h1');
  const kicker = cover.querySelector<HTMLElement>('.cover-kicker');
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  let words: HTMLSpanElement | null = null;
  let alt: HTMLSpanElement | null = null;
  let state = START;
  const said = () => countWords(kicker?.textContent ?? '');
  const wrapped = () => Boolean(words && alt && words.parentNode === h1 && alt.parentNode === h1);

  function wrap() {
    words = document.createElement('span');
    words.className = 'title-words';
    words.textContent = h1!.textContent;
    alt = document.createElement('span');
    alt.className = 'title-alt';
    alt.setAttribute('aria-hidden', 'true');
    alt.textContent = said();
    h1!.replaceChildren(words, alt);
  }
  /** The other words on one line, as large as the title's box takes. */
  function fit() {
    alt!.style.fontSize = '';
    // Text doesn't scale quite in step with its size: measured again, and a little under.
    let scale = 1;
    for (let i = 0; i < 3; i++) {
      const over = Math.max(alt!.offsetWidth / h1!.offsetWidth, alt!.offsetHeight / h1!.offsetHeight);
      if (over <= 1) break;
      scale = Math.floor((scale / over) * 0.98 * 1000) / 1000;
      alt!.style.fontSize = `${scale}em`;
    }
  }
  function reset() {
    if (wrapped()) h1!.textContent = words!.textContent;
    h1?.classList.remove('swapped');
    words = alt = null;
    state = START;
  }

  /** Both wordings' text, in CSS px from the cover's corner. */
  function box(): Box | null {
    const b = textBox(wrapped() ? [words!, alt!] : [h1!]);
    if (!b || b.x1 - b.x0 < 2 || b.y1 - b.y0 < 2) return null;
    const c = cover.getBoundingClientRect();
    return { x0: b.x0 - c.left, y0: b.y0 - c.top, x1: b.x1 - c.left, y1: b.y1 - c.top };
  }

  return {
    /**
     * `video` is the cover video (picture over mask, each w × h), shown with
     * object-fit: cover as `r` in a cover bw × bh. `unmoved` takes the title's box to
     * where the subject layer drew it before it moved (cover-depth.ts). Gives the share
     * measured, or null.
     */
    check(video: HTMLVideoElement, w: number, h: number, r: { sx: number; sy: number; sw: number; sh: number }, bw: number, bh: number, unmoved: (b: Box) => Box = (b) => b): number | null {
      if (!h1 || !ctx || h1.classList.contains('visually-hidden')) return null;
      // Written over (an album's name): start again from what it says now.
      if (words && !wrapped()) reset();
      // The other words follow the kicker and the box while they don't show.
      if (wrapped() && !state.alt) {
        if (alt!.textContent !== said()) alt!.textContent = said();
        fit();
      }
      const mw = MASK_WIDTH;
      const mh = Math.max(1, Math.round((MASK_WIDTH * h) / w));
      if (canvas.width !== mw || canvas.height !== mh) {
        canvas.width = mw;
        canvas.height = mh;
      }
      ctx.drawImage(video, 0, h, w, h, 0, 0, mw, mh);
      const data = ctx.getImageData(0, 0, mw, mh).data;
      const share = () => {
        const b = box();
        if (!b) return null;
        const v = toVideo(unmoved(b), r, bw, bh);
        const k = mw / w;
        return coveredShare(data, mw, mh, { x0: v.x0 * k, y0: v.y0 * k, x1: v.x1 * k, y1: v.y1 * k });
      };
      let s = share();
      if (s === null) return null;
      // The first time it's hidden, the other words go in, and the box takes them in too.
      if (!state.hidden && s >= HIDDEN && !wrapped()) {
        wrap();
        fit();
        s = share() ?? 0;
      }
      const next = nextSwap(state, s);
      if (next.alt !== state.alt) h1.classList.toggle('swapped', next.alt);
      state = next;
      return s;
    },
    stop: reset,
  };
}
