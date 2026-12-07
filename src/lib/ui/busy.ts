// Slow work shows inside its button (round 18, Q6). A button that starts work
// stays enabled and keeps focus while it runs: `disabled` dropped keyboard
// focus to the page and VoiceOver lost its place. It says aria-busy instead,
// further presses are ignored until it settles, and after SLOW_MS a small ring
// takes the place of its label, so quick work never flashes.

/** Under this, work feels immediate and shows nothing (NN/g: 1 second). */
export const SLOW_MS = 1000;

const timers = new WeakMap<HTMLElement, number>();

/** Mark `el` busy (or done). Safe to call twice either way. */
export function setBusy(el: HTMLElement | null | undefined, on: boolean) {
  if (!el) return;
  clearTimeout(timers.get(el));
  el.querySelector(':scope > .busy-ring')?.remove();
  el.classList.remove('is-slow');
  if (!on) {
    el.removeAttribute('aria-busy');
    el.style.removeProperty('--busy-c');
    return;
  }
  el.setAttribute('aria-busy', 'true');
  timers.set(el, window.setTimeout(() => {
    if (el.getAttribute('aria-busy') !== 'true') return;
    el.style.setProperty('--busy-c', getComputedStyle(el).color);
    const ring = document.createElement('span');
    ring.className = 'busy-ring';
    ring.setAttribute('aria-hidden', 'true');
    el.append(ring);
    el.classList.add('is-slow');
  }, SLOW_MS));
}

/** True while `el` is busy: handlers can return early. */
export const isBusy = (el: Element | null | undefined) => el?.getAttribute('aria-busy') === 'true';

export function startBusy() {
  // A press on a busy control is swallowed before its own handlers run, so
  // nothing starts twice. Typing and Tab still work: focus stays put.
  addEventListener('click', (e) => {
    const el = (e.target as Element | null)?.closest?.('button[aria-busy="true"], a[aria-busy="true"], [role="button"][aria-busy="true"]');
    if (!el) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);
}
