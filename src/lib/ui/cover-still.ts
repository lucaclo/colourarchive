// A still photo on the cover (cover-photo.ts) with its subject in front of the title:
// the same photo again over the title, under the same scrim, cut to its subject by
// the mask the Mac made (lib/motion/cover-mask.ts). Only the title goes behind it
// (`.cover.has-depth`). Nothing moves, so Reduce Motion keeps it. No WebGL: an
// image and a CSS alpha mask, drawn with the same fit as the photo underneath.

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

  const mask = new Image();
  mask.src = state.png;
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    layer.remove();
    cover.classList.remove('has-depth');
  };
  Promise.all([img.decode(), mask.decode()]).then(() => {
    if (stopped) return;
    cover.classList.add('has-depth');
    layer.classList.add('on');
  }, stop); // no mask (not published yet): the title stays in front
  return stop;
}
