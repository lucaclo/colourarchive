// Focus that glides (Round 20, D4).
//
// With the keyboard, each control drew its own outline, so a Tab was a ring
// vanishing in one place and appearing in another. Now one ring follows the
// focus: it fades in where focus lands first, and from there each Tab carries
// it to the next control on --spring-move. It stands in for the control's own
// outline only where that outline is drawn outside the control; controls with
// an inset ring (a photo's frame, whose neighbours touch, or a menu row) keep
// theirs, and so do controls that show focus without an outline. A modal
// <dialog> sits in the top layer, above anything this can draw, so focus in
// one keeps its own outlines too. With the mouse nothing changes.
//
// Reduce Motion: it jumps.

import { radiusOf } from './ring';

const INFLATE = 3;
const FOLLOW_MS = 600;

const reduce = matchMedia('(prefers-reduced-motion: reduce)');

/** True when the glide should stand in for this element's own focus ring. */
function takes(el: Element): boolean {
  if (!el.isConnected || !el.matches(':focus-visible')) return false;
  try {
    if (el.closest('dialog:modal')) return false;
  } catch {
    /* no :modal here */
  }
  const cs = getComputedStyle(el);
  if (cs.outlineStyle === 'none' || parseFloat(cs.outlineWidth) === 0) return false;
  return parseFloat(cs.outlineOffset) >= 0;
}

export function startFocusGlide() {
  const ring = document.createElement('div');
  ring.className = 'focus-glide';
  ring.setAttribute('aria-hidden', 'true');
  document.body.append(ring);

  let keyed = false;
  let target: Element | null = null;
  let shown = false;
  let followUntil = 0;
  let raf = 0;

  function hide() {
    target?.removeAttribute('data-glide');
    target = null;
    shown = false;
    ring.classList.remove('on', 'go');
  }
  function measure() {
    if (!target) return false;
    const r = target.getBoundingClientRect();
    if (!target.isConnected || (!r.width && !r.height)) { hide(); return false; }
    const rad = radiusOf(target, r.width, r.height);
    ring.style.translate = `${(r.left - INFLATE).toFixed(2)}px ${(r.top - INFLATE).toFixed(2)}px`;
    ring.style.width = `${r.width + 2 * INFLATE}px`;
    ring.style.height = `${r.height + 2 * INFLATE}px`;
    ring.style.borderRadius = `${rad + INFLATE}px`;
    return true;
  }
  // For a moment after it moves, the target may still be settling (a menu
  // growing in, the page scrolling it into view): keep measuring.
  function follow() {
    raf = 0;
    if (!target || !measure()) return;
    if (performance.now() < followUntil) raf = requestAnimationFrame(follow);
  }

  function to(el: Element) {
    if (!keyed || !takes(el)) { hide(); return; }
    if (target !== el) target?.removeAttribute('data-glide');
    target = el;
    el.setAttribute('data-glide', '');
    // The first one fades in where it is; after that it travels.
    ring.classList.toggle('go', shown && !reduce.matches);
    if (!shown) ring.classList.remove('on');
    measure();
    ring.classList.add('on');
    shown = true;
    followUntil = performance.now() + FOLLOW_MS;
    if (!raf) raf = requestAnimationFrame(follow);
  }

  addEventListener('keydown', () => { keyed = true; }, true);
  addEventListener('pointerdown', () => { keyed = false; hide(); }, { capture: true, passive: true });
  document.addEventListener('focusin', (e) => to(e.target as Element));
  document.addEventListener('focusout', (e) => {
    if (e.relatedTarget) return;
    // Focus going nowhere (the window losing it, or the element going away).
    setTimeout(() => { if (!document.activeElement || document.activeElement === document.body) hide(); });
  });
  // Scrolling by hand with focus left on a control: the ring stays on it,
  // without trailing behind.
  const along = () => {
    if (!target) return;
    if (performance.now() >= followUntil) ring.classList.remove('go');
    if (!raf) raf = requestAnimationFrame(follow);
    followUntil = Math.max(followUntil, performance.now() + 100);
  };
  addEventListener('scroll', along, { passive: true, capture: true });
  addEventListener('resize', along, { passive: true });
}
