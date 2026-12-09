// A still photo on the cover (cover-photo.ts) with its subject in front of the title:
// the same photo again over the title, under the same scrim, cut to its subject by
// the mask the Mac made (lib/motion/cover-mask.ts). Only the title goes behind it
// (`.cover.has-depth`). The layer itself is still, so Reduce Motion keeps it. No WebGL:
// an image and a CSS alpha mask, drawn with the same fit as the photo underneath.
//
// A still cover breathes (breathe): the photo, and its subject layer with it, push in
// by 4% toward the subject over 20 s and back. One CSS animation on both, about one
// origin (`--breathe-at` on .cover), so the subject never slips off itself. CSS keeps
// it off under Reduce Motion; a moving cover never breathes.

import { MAX_SHIFT, moveDepth, setShift, type Shift, SMEAR, smearSteps } from './cover-depth';
import { coverRect } from './cover-motion';

/** A frame's `data-cover-mask`: absent, not checked yet; empty, nothing worth cutting; else the PNG. */
export const coverMaskAttr = (mask: { png: string } | null | undefined): string | undefined =>
  mask === undefined ? undefined : (mask?.png ?? '');

export type MaskState = { kind: 'unchecked' } | { kind: 'none' } | { kind: 'mask'; png: string };

/** The attribute read back. */
export const maskState = (attr: string | undefined): MaskState =>
  attr === undefined ? { kind: 'unchecked' } : attr ? { kind: 'mask', png: attr } : { kind: 'none' };

/** Ask the Mac for a mask: a still (no loops), not checked yet, on a page that can make one. */
export const wantsMask = (frame: { loops?: string; coverMask?: string }, canMake: boolean): boolean =>
  canMake && !frame.loops && maskState(frame.coverMask).kind === 'unchecked';

/** `url("…")` for a CSS mask, with the quotes and backslashes in it escaped. */
export const cssUrl = (url: string): string => `url("${url.replace(/["\\]/g, '\\$&')}")`;

/**
 * Lay this still's subject over the title. The returned function takes it down
 * again. Nothing (a no-op) when the frame has no mask.
 */
export function showStillDepth(frame: HTMLElement, photo: HTMLImageElement): () => void {
  const state = maskState(frame.dataset.coverMask);
  const cover = document.getElementById('cover-photo')?.parentElement;
  if (state.kind !== 'mask' || !cover) return () => {};

  const layer = document.createElement('div');
  layer.className = 'cover-depth cover-still';
  layer.setAttribute('aria-hidden', 'true');
  const url = cssUrl(state.png);
  layer.style.setProperty('-webkit-mask-image', url);
  layer.style.setProperty('mask-image', url);
  const img = document.createElement('img');
  img.alt = '';
  img.decoding = 'async';
  // The photo's own sizes and sources, so it's the same file, already loaded.
  img.sizes = photo.sizes;
  img.srcset = frame.dataset.set ?? '';
  img.src = frame.dataset.full ?? '';
  layer.append(img);
  cover.append(layer);
  inStep(layer);

  const mask = new Image();
  mask.src = state.png;
  // It moves a little with the scroll or the tilt (cover-depth.ts). The photo behind still
  // has the subject in it, so copies of the layer go under it at even steps of the shift:
  // they draw its own edge across the gap. Only while it's moved; at rest there are none.
  let copies: HTMLElement[] = [];
  const smear = (d: Shift) => {
    if (!d.x && !d.y) {
      for (const c of copies) c.remove();
      copies = [];
      return;
    }
    if (!copies.length) {
      copies = Array.from({ length: SMEAR }, () => {
        const c = layer.cloneNode(true) as HTMLElement; // the same image and mask, already decoded
        c.classList.add('cover-smear');
        layer.before(c); // each above the one before, all under the layer
        inStep(c);
        return c;
      });
    }
    smearSteps(d, SMEAR).forEach((step, i) => setShift(copies[i], step));
  };
  let depth = { stop: () => {} };
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    depth.stop();
    smear({ x: 0, y: 0 });
    layer.remove();
    cover.classList.remove('has-depth');
  };
  Promise.all([img.decode(), mask.decode()]).then(() => {
    if (stopped) return;
    cover.classList.add('has-depth');
    layer.classList.add('on');
    depth = moveDepth(layer, cover, MAX_SHIFT, smear);
  }, stop); // no mask (not published yet): the title stays in front
  return stop;
}

/** How far a still cover pushes in (`@keyframes coverBreathe` in global.css). */
export const BREATHE_SCALE = 1.04;
const BREATHS = ['coverBreathe', 'coverBreatheBack'];

type Point = { x: number; y: number };

/** The alpha-weighted centre of an RGBA buffer, 0–1 of the picture; null when it's all clear. */
export function alphaCentroid(rgba: ArrayLike<number>, w: number, h: number): Point | null {
  let sum = 0;
  let sx = 0;
  let sy = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = rgba[(y * w + x) * 4 + 3];
      sum += a;
      sx += a * (x + 0.5);
      sy += a * (y + 0.5);
    }
  }
  return sum ? { x: sx / sum / w, y: sy / sum / h } : null;
}

/** A point of a w × h picture (0–1 of it), drawn with `object-fit: cover` in a bw × bh box: 0–1 of the box. */
export function coverPoint(p: Point, w: number, h: number, bw: number, bh: number): Point {
  const r = coverRect(w, h, bw, bh);
  return { x: (p.x * w - r.sx) / r.sw, y: (p.y * h - r.sy) / r.sh };
}

/**
 * An origin to push in about without showing an edge: scaled by s ≥ 1 about a point
 * inside the box, the box still covers itself; about one outside it (a subject the
 * crop cut off), it wouldn't.
 */
export const breatheOrigin = (p: Point): Point => ({
  x: Math.min(1, Math.max(0, p.x)),
  y: Math.min(1, Math.max(0, p.y)),
});

/** The subject's centre from its mask (framed as the whole photo), and the mask's size. */
async function subjectCentre(png: string): Promise<{ at: Point; w: number; h: number } | null> {
  const img = new Image();
  img.src = png;
  await img.decode();
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const k = Math.min(1, 96 / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * k));
  canvas.height = Math.max(1, Math.round(h * k));
  const c = canvas.getContext('2d', { willReadFrequently: true });
  if (!c || !w || !h) return null;
  c.drawImage(img, 0, 0, canvas.width, canvas.height);
  const at = alphaCentroid(c.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
  return at && { at, w, h };
}

const breaths = (el: Element) =>
  el.getAnimations({ subtree: true }).filter((a): a is CSSAnimation => a instanceof CSSAnimation && BREATHS.includes(a.animationName));

/** A subject layer added after the photo began breathing: put it at the photo's point in the breath. */
function inStep(layer: HTMLElement) {
  const box = document.getElementById('cover-photo');
  const ref = box && breaths(box)[0];
  if (!ref) return;
  for (const a of breaths(layer)) {
    // Running: the same start, as a new one's own start is a frame or two later.
    if (ref.playState === 'running' && ref.startTime !== null) a.startTime = ref.startTime;
    else a.currentTime = ref.currentTime;
  }
}

/**
 * Let this still cover breathe (`.cover.breathe`). `stop` ends it; `aim` points it
 * at the frame's subject again, for a mask that arrives later.
 */
export function breathe(frame: HTMLElement): { stop: () => void; aim: () => void } {
  const box = document.getElementById('cover-photo');
  const cover = box?.parentElement;
  if (!box || !cover) return { stop: () => {}, aim: () => {} };
  let subject: { at: Point; w: number; h: number } | null = null;
  let png = '';
  let stopped = false;
  const pct = (v: number) => `${(v * 100).toFixed(2)}%`;
  // The photo's centre until there's a subject; the origin moves with the box's shape.
  const place = () => {
    const o = subject ? breatheOrigin(coverPoint(subject.at, subject.w, subject.h, box.clientWidth, box.clientHeight)) : { x: 0.5, y: 0.5 };
    cover.style.setProperty('--breathe-at', `${pct(o.x)} ${pct(o.y)}`);
  };
  const aim = () => {
    const state = maskState(frame.dataset.coverMask);
    if (stopped || state.kind !== 'mask' || state.png === png) return;
    png = state.png;
    subjectCentre(png).then((c) => {
      if (stopped || png !== state.png) return;
      subject = c;
      place();
    }, () => {}); // no mask yet: the centre
  };
  place();
  cover.classList.add('breathe');
  aim();
  const resized = new ResizeObserver(place);
  resized.observe(box);
  // Held while the cover is off screen or the page hidden.
  let onScreen = true;
  const sync = () => cover.classList.toggle('breathe-paused', !onScreen || document.hidden);
  const seen = new IntersectionObserver(([e]) => {
    onScreen = e.isIntersecting;
    sync();
  });
  seen.observe(box);
  document.addEventListener('visibilitychange', sync);
  return {
    aim,
    stop: () => {
      if (stopped) return;
      stopped = true;
      resized.disconnect();
      seen.disconnect();
      document.removeEventListener('visibilitychange', sync);
      cover.classList.remove('breathe', 'breathe-paused');
      cover.style.removeProperty('--breathe-at');
    },
  };
}
