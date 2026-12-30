// Swipe away (round 20, L6). On touch, the Undo bar and the quiet corner notes follow
// a finger down and go when let go past SWIPE_PX, or flicked faster than SWIPE_V;
// otherwise they spring back. One listener for the whole page: a note is anything in
// SWIPEABLE. Going is what its own close does: the handler given to onSwipeAway, else
// its Dismiss button, else it hides. Reduce Motion: it doesn't follow, it fades.

/** Let go this far down, in CSS px, and it goes. */
export const SWIPE_PX = 24;
/** Or flicked down at least this fast, in px per ms. */
export const SWIPE_V = 0.11;
/** Below this a touch is a tap, not a swipe, however quick. */
export const SLOP_PX = 6;

/** Gone, for a touch let go `dy` px below where it started, moving at `v` px/ms (down is +). */
export function swipedAway(dy: number, v: number): boolean {
  return dy > SWIPE_PX || (dy > SLOP_PX && v > SWIPE_V);
}

/** Where the note sits while held: with the finger going down, a fifth of it going up. */
export const heldAt = (dy: number) => (dy >= 0 ? dy : dy * 0.2);

/** Down-speed over the last ~80 ms of samples ({ t: ms, y: px }), px per ms. */
export function speed(samples: { t: number; y: number }[], window = 80): number {
  if (samples.length < 2) return 0;
  const last = samples[samples.length - 1];
  let first = samples[0];
  for (const s of samples) if (last.t - s.t <= window) { first = s; break; }
  const dt = last.t - first.t;
  return dt > 0 ? (last.y - first.y) / dt : 0;
}

export const SWIPEABLE = '.undo-bar, .inbox-note, .album-note, .lb-note, .zn-savenote, .zn-toast, .scout-mapmsg';

const handlers = new WeakMap<Element, () => void>();
/** What swiping `el` away does, in place of its Dismiss button. */
export function onSwipeAway(el: Element, fn: () => void) { handlers.set(el, fn); }

// Lazily, so the pure functions above can be tested without a window.
const reduce = { get matches() { return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches; } };
const curve = (name: string, fallback: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

function dismiss(el: HTMLElement) {
  const fn = handlers.get(el);
  if (fn) return fn();
  const x = el.querySelector<HTMLButtonElement>('button[aria-label="Dismiss"]');
  if (x) x.click();
  else el.hidden = true;
}

export function startSwipeAway() {
  let held: { el: HTMLElement; id: number; x: number; y: number; samples: { t: number; y: number }[]; moving: boolean } | null = null;

  const setY = (el: HTMLElement, y: number) => { el.style.translate = y ? `0 ${y}px` : ''; };

  addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch' || !e.isPrimary) return;
    // A touch that never ended (its note went from under it): start again.
    if (held) { held.el.classList.remove('swiping'); setY(held.el, 0); held = null; }
    const el = (e.target as Element | null)?.closest?.<HTMLElement>(SWIPEABLE);
    if (!el || el.hidden) return;
    held = { el, id: e.pointerId, x: e.clientX, y: e.clientY, samples: [{ t: e.timeStamp, y: e.clientY }], moving: false };
    el.dispatchEvent(new CustomEvent('swipe:hold'));
  }, { passive: true });

  addEventListener('pointermove', (e) => {
    if (!held || e.pointerId !== held.id) return;
    const dy = e.clientY - held.y;
    held.samples.push({ t: e.timeStamp, y: e.clientY });
    if (held.samples.length > 12) held.samples.shift();
    if (!held.moving && Math.abs(dy) > SLOP_PX && Math.abs(dy) > Math.abs(e.clientX - held.x)) {
      held.moving = true;
      held.el.classList.add('swiping');
    }
    if (held.moving && !reduce.matches) setY(held.el, heldAt(dy));
  }, { passive: true });

  const letGo = (e: PointerEvent) => {
    if (!held || e.pointerId !== held.id) return;
    const { el, moving } = held;
    const dy = e.clientY - held.y;
    const gone = moving && e.type === 'pointerup' && swipedAway(dy, speed(held.samples));
    held = null;
    el.classList.remove('swiping');
    if (!gone) {
      el.dispatchEvent(new CustomEvent('swipe:release'));
      const from = el.style.translate;
      setY(el, 0);
      if (from && !reduce.matches) el.animate([{ translate: from }, { translate: '0 0' }], { duration: 360, easing: curve('--spring-press', 'ease-out') });
      return;
    }
    // A swipe that began on a button isn't a press of it. A swipe seldom ends in a
    // click at all, so the guard doesn't wait for one.
    const swallow = (c: Event) => { c.preventDefault(); c.stopPropagation(); };
    addEventListener('click', swallow, { capture: true, once: true });
    setTimeout(() => removeEventListener('click', swallow, true), 350);
    const at = reduce.matches ? 0 : heldAt(dy);
    const out = el.animate(
      reduce.matches
        ? [{ opacity: 1 }, { opacity: 0 }]
        : [{ translate: `0 ${at}px`, opacity: 1 }, { translate: `0 ${at + 28}px`, opacity: 0 }],
      { duration: 150, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' },
    );
    out.onfinish = () => {
      // The guard is for the touch's own click; the Dismiss pressed below is ours.
      removeEventListener('click', swallow, true);
      dismiss(el);
      setY(el, 0);
      requestAnimationFrame(() => out.cancel());
    };
  };
  addEventListener('pointerup', letGo, { passive: true });
  addEventListener('pointercancel', letGo, { passive: true });
}
