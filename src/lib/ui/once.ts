// Nothing done twice (round 18, Q1). A control marked `data-once` that saves,
// downloads, shares or opens something takes one press, and a second press
// that lands within SAME_PRESS_MS is the same press: a double click, a bounced
// tap or an impatient second try. The busy state covers slow work; this
// covers work that finished before the second press arrived.

/** Longer than macOS's default double-click interval (about 0.5 s). */
export const SAME_PRESS_MS = 600;

/** True when a press at `now` is a new one, given when the last was taken. */
export function isNewPress(last: number | undefined, now: number): boolean {
  return last === undefined || now - last >= SAME_PRESS_MS;
}

export function startOnce() {
  const taken = new WeakMap<Element, number>();
  // Capture on window: runs before the control's own listeners and before a
  // link follows its href.
  addEventListener('click', (e) => {
    const el = (e.target as Element | null)?.closest?.('[data-once]');
    if (!el) return;
    const now = e.timeStamp || performance.now();
    if (isNewPress(taken.get(el), now)) {
      taken.set(el, now);
      return;
    }
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);
}
